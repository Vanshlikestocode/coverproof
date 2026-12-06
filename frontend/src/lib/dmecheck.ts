/**
 * DME pre-bill documentation check. Runs entirely in the browser: pure functions over the pasted text, no network,
 * no storage. Each result cites quote ids from dme-checklists.json (built verbatim from the LCD, Policy Article
 * and SDR A55426). A criterion is "met" only on explicit evidence that satisfies the numeric threshold; anything
 * ambiguous is "unclear" so a person reads it.
 */

export type Status = "met" | "not_met" | "unclear" | "missing";
export type Result = { id: string; label: string; status: Status; detail: string; evidence?: string; cites: string[] };
export type Check = { item: "pap" | "oxygen"; results: Result[]; modifier: string; ready: boolean };

const sentenceAround = (text: string, idx: number) => {
  const start = Math.max(text.lastIndexOf("\n", idx), text.lastIndexOf(". ", idx) + 1, 0);
  let end = text.slice(idx).search(/\n|\.\s/);
  end = end < 0 ? text.length : idx + end + 1;
  return text.slice(start, end).trim().slice(0, 240);
};

const NEGATED = /\b(no|not|denies|denied|without|never|declin\w+|pending|unable|lacks?|absent|negative for|refus\w+|\w+n't)\b/i;
// "keep SpO2 > 88%" is an instruction, not a result.
const TARGET = /(>|≥|>=|\b(above|target|goal|keep|maintain|titrate)\b)/i;
const TEST = /\b(oximetry|SpO2|SaO2|saturation|blood gas|ABG|PaO2|PO2)\b/i;

/** The comma/semicolon/sentence clause around a match: the scope in which a negation applies. */
function clause(text: string, idx: number, len: number) {
  const before = text.slice(0, idx).search(/[,;.](?=\s[^,;.]*$)/);
  const after = text.slice(idx + len).search(/[,;.](\s|$)/);
  return text.slice(before + 1, after < 0 ? text.length : idx + len + after);
}

function matches(text: string, re: RegExp) {
  return [...text.matchAll(new RegExp(re.source, "gi"))].filter((m) => !NEGATED.test(clause(text, m.index, m[0].length)));
}

/** First un-negated match, as the sentence it sits in. With `context`, that sentence must match it too. */
function find(text: string, re: RegExp, context?: RegExp): string | undefined {
  return matches(text, re)
    .map((m) => sentenceAround(text, m.index))
    .find((s) => !context || context.test(s));
}

type Num = { value: number; evidence: string; all: number[] };
function num(text: string, re: RegExp): Num | undefined {
  const ms = matches(text, re).filter((m) => !TARGET.test(clause(text, m.index, m[0].length)));
  return ms.length ? { value: parseFloat(ms[0][1]), evidence: sentenceAround(text, ms[0].index), all: ms.map((m) => parseFloat(m[1])) } : undefined;
}
const mixed = (n: Num | undefined, band: (v: number) => number) => !!n && new Set(n.all.map(band)).size > 1;

const IN_PERSON = /\b(in[- ]person|face[- ]to[- ]face|office visit|clinic visit)\b/i;
const REMOTE = /\b(telehealth|telemedicine|video visit|virtual visit)\b/i;
const NPI = /\bNPI\b/i;
const SIGNED = /\b(signed|signature|e-?signed|electronically signed)\b/i;
const ORDER = /\b(standard written order|SWO|written order|prescription)\b/i;
const ORDER_DATE = /\b(order date|date of order|ordered on|dated)\b/i;
const SUPPLIER_STATEMENT = /\b(attestation|supplier[- ](prepared|completed|questionnaire|statement|form)|completed by (the )?supplier)\b/i;
const POD = /\b(proof of delivery|delivery (slip|ticket|receipt|confirmation)|delivered (on|to)|signed for delivery)\b/i;

function sdrResults(text: string): Result[] {
  const hit = matches(text, ORDER)[0];
  const order = hit && sentenceAround(text, hit.index);
  // Only the words next to the order count: a signature elsewhere in the chart is not on the SWO.
  const near = hit ? text.slice(Math.max(0, hit.index - 60), hit.index + 240) : "";
  const has = (re: RegExp) => matches(near, re).length > 0;
  const missing = [
    !has(NPI) && !/\bDr\.?\s+[A-Z]/.test(near) && "treating practitioner name or NPI",
    !has(SIGNED) && "practitioner signature",
    !has(ORDER_DATE) && "order date",
  ].filter(Boolean) as string[];
  const stamp = /\b(signature|date) stamp\b/i.test(text);
  const supplier = find(text, SUPPLIER_STATEMENT);
  const pod = find(text, POD);
  return [
    {
      id: "swo",
      label: "Standard Written Order with every required element",
      status: stamp ? "not_met" : !order ? "missing" : missing.length ? "unclear" : "met",
      detail: stamp
        ? "A signature or date stamp is mentioned; stamps are not allowed."
        : !order
          ? "No written order found in the text."
          : missing.length
            ? `Order found, but not shown: ${missing.join(", ")}.`
            : "Order with practitioner, date and signature found. Confirm the item description and quantity on the SWO itself.",
      evidence: order,
      cites: ["swo", "swo_signature"],
    },
    {
      id: "supplier_statements",
      label: "Evidence comes from the treating practitioner's records",
      status: supplier ? "unclear" : "met",
      detail: supplier
        ? "The text relies on a supplier-prepared statement or attestation. On their own these don't support medical necessity; find the same facts in the practitioner's notes."
        : "No supplier-prepared statement or attestation is used as evidence in the pasted text.",
      evidence: supplier,
      cites: ["supplier_statements", "medical_record"],
    },
    {
      id: "pod",
      label: "Proof of delivery on file",
      status: pod ? "met" : "missing",
      detail: pod ? "Delivery documentation is mentioned. It must show the beneficiary's or designee's signature and the delivery date." : "No proof of delivery mentioned.",
      evidence: pod,
      cites: ["pod"],
    },
  ];
}

const SYMPTOMS = /\b(excessive daytime sleepiness|daytime sleepiness|sleepy|somnolence|impaired cognition|cognitive impairment|mood disorder|depression|insomnia|hypertension|ischemic heart disease|coronary artery disease|stroke|CVA)\b/i;

export function checkPap(text: string): Check {
  const t = text.replace(/\s+/g, " ");
  const results: Result[] = [];

  const evalHit = find(t, new RegExp(`${IN_PERSON.source}[^.]{0,80}\\b(evaluation|visit|exam|assessment)\\b|\\b(evaluation|visit|exam)\\b[^.]{0,60}${IN_PERSON.source}`, "i"));
  const remote = find(t, REMOTE);
  results.push({
    id: "in_person_eval",
    label: "In-person evaluation before the sleep test",
    status: evalHit ? "met" : remote ? "unclear" : "missing",
    detail: evalHit
      ? "In-person evaluation documented. Check that its date is before the sleep test."
      : remote
        ? "Only a telehealth or video visit is mentioned; the LCD asks for an in-person evaluation."
        : "No in-person clinical evaluation found.",
    evidence: evalHit ?? remote,
    cites: ["in_person_eval"],
  });

  const ahi = num(t, /\b(?:AHI|RDI|apnea[- ]hypopnea index|respiratory disturbance index)\b[^0-9.]{0,30}(\d{1,3}(?:\.\d+)?)/i);
  const events = num(t, /\b(\d{1,4})\s+(?:total\s+)?(?:respiratory\s+|apnea\s+and\s+hypopnea\s+)?events\b(?!\s*(?:per|\/|an|a)\s*h)/i);
  const symptom = find(t, SYMPTOMS);
  let st: Status = "missing";
  let detail = "No AHI or RDI result found.";
  if (ahi) {
    const v = ahi.value;
    if (mixed(ahi, (x) => (x >= 15 ? 2 : x >= 5 ? 1 : 0))) [st, detail] = ["unclear", `Several AHI/RDI values (${ahi.all.join(", ")}) point to different results; check which test qualifies.`];
    else if (v >= 15) {
      if (!events) [st, detail] = ["unclear", `AHI/RDI ${v} qualifies, but the total number of events is not stated (at least 30 are required).`];
      else if (events.value >= 30) [st, detail] = ["met", `AHI/RDI ${v} (at least 15) with ${events.value} events (at least 30).`];
      else [st, detail] = ["not_met", `AHI/RDI ${v}, but only ${events.value} events; at least 30 are required.`];
    } else if (v >= 5) {
      if (!symptom) [st, detail] = ["not_met", `AHI/RDI ${v} is between 5 and 14, which needs a documented qualifying symptom or condition; none was found.`];
      else if (!events) [st, detail] = ["unclear", `AHI/RDI ${v} with a qualifying symptom, but the total number of events is not stated (at least 10 are required).`];
      else if (events.value >= 10) [st, detail] = ["met", `AHI/RDI ${v} with a qualifying symptom and ${events.value} events (at least 10).`];
      else [st, detail] = ["not_met", `AHI/RDI ${v}, but only ${events.value} events; at least 10 are required.`];
    } else [st, detail] = ["not_met", `AHI/RDI ${v} is below 5.`];
  }
  results.push({ id: "sleep_test", label: "Qualifying sleep test (AHI/RDI and event count)", status: st, detail, evidence: ahi?.evidence, cites: ahi && ahi.value < 15 ? ["sleep_test_low", "symptoms_a", "symptoms_b"] : ["sleep_test"] });

  const instr = find(t, /\b(instruct|educat|train|taught|demonstrat)\w*\b[^.]{0,100}\b(use|care|mask|device|cpap|equipment)\b/i);
  results.push({
    id: "instruction",
    label: "Instruction in use and care of the device",
    status: instr ? "met" : "missing",
    detail: instr ? "Instruction in use and care documented." : "No record that the beneficiary or caregiver was instructed in using and caring for the device.",
    evidence: instr,
    cites: ["instruction"],
  });

  const hours = num(t, /(\d{1,2}(?:\.\d+)?)\s*(?:\+\s*)?(?:hours|hrs|h)\b[^.]{0,30}\bnight/i);
  const pct = num(t, /(\d{1,3})\s*%\s*(?:of\s*)?(?:the\s*)?nights/i);
  const reeval = find(t, /\b(re-?evaluat\w*|follow[- ]up (visit|evaluation))\b/i);
  const improved = !!find(t, /\b(improv\w*|benefit\w*|resolved|less sleepy|better)\b/i);
  let cst: Status = "missing";
  let cdetail = "Not documented yet. This is needed only from the 4th month's claim: an in-person re-evaluation between day 31 and day 91, plus adherence of 4+ hours a night on 70% of nights in a 30-day period.";
  if (hours || pct || reeval) {
    const adherent = hours && pct && hours.value >= 4 && pct.value >= 70;
    if (adherent && reeval && improved) [cst, cdetail] = ["met", `Adherence ${hours!.value} h on ${pct!.value}% of nights, with a re-evaluation documenting improvement. Check it fell between day 31 and day 91.`];
    else if ((hours && hours.value < 4) || (pct && pct.value < 70)) [cst, cdetail] = ["not_met", "Adherence below 4 hours a night on 70% of nights."];
    else [cst, cdetail] = ["unclear", `Partly documented: ${[!adherent && "adherence (hours and % of nights)", !reeval && "re-evaluation", !improved && "symptom improvement"].filter(Boolean).join(", ")} not shown.`];
  }
  results.push({ id: "continued", label: "Months 4+: re-evaluation and adherence", status: cst, detail: cdetail, evidence: hours?.evidence ?? pct?.evidence ?? reeval, cites: ["continued", "reeval"] });

  results.push(...sdrResults(t));
  const initialOk = ["in_person_eval", "sleep_test", "instruction"].every((id) => results.find((r) => r.id === id)!.status === "met");
  const contOk = results.find((r) => r.id === "continued")!.status === "met";
  return {
    item: "pap",
    results,
    ready: initialOk && results.every((r) => r.id === "continued" || r.status === "met"),
    modifier: initialOk
      ? contOk
        ? "KX may be added for months 1 to 3 and from month 4 (initial and continued criteria are met)."
        : "KX may be added for months 1 to 3. Do not add KX from month 4 until re-evaluation and adherence are documented."
      : "Do not add KX: the initial coverage criteria are not all met.",
  };
}

export function checkOxygen(text: string): Check {
  const t = text.replace(/\s+/g, " ");
  const results: Result[] = [];

  const ordered = find(t, /\b(ordered|reviewed|evaluated|interpreted)\b[^.]{0,80}\b(oximetry|blood gas|ABG|SpO2|saturation|PaO2|PO2)\b|\b(oximetry|blood gas|ABG|SpO2|saturation|results|test|study)\b[^.]{0,80}\b(reviewed|evaluated|interpreted) by\b/i);
  results.push({
    id: "ordered_evaluated",
    label: "Test ordered and evaluated by the treating practitioner",
    status: ordered ? "met" : "missing",
    detail: ordered ? "The practitioner ordered or reviewed the blood gas study." : "No record that the treating practitioner ordered and evaluated the test.",
    evidence: ordered,
    cites: ["ordered_evaluated"],
  });

  const po2 = num(t, /\b(?:PaO2|PO2|PO 2|arterial PO2)\b[^0-9]{0,20}(\d{2,3})/i);
  const sat = num(t, /\b(?:SpO2|SaO2|O2 sat\w*|oxygen saturation|saturation)\b[^0-9]{0,25}(\d{2,3})\s*%?/i);
  const roomAir = /\broom air\b/i.test(t);
  const qualifier = find(t, /\b(dependent edema|pedal edema|edema|pulmonary hypertension|cor pulmonale|P pulmonale|erythrocythemia|polycythemia|hematocrit\s*(?:of\s*)?(?:5[7-9]|[6-9]\d))\b/i);
  let gst: Status = "missing";
  let gdetail = "No PO2 or oxygen saturation value found.";
  let group: 0 | 1 | 2 = 0;
  if (po2 || sat) {
    const g1 = (po2 && po2.value <= 55) || (sat && sat.value <= 88);
    const g2 = (po2 && po2.value >= 56 && po2.value <= 59) || (sat && sat.value === 89);
    const label = [po2 && `PO2 ${po2.value} mm Hg`, sat && `saturation ${sat.value}%`].filter(Boolean).join(", ");
    const exertion = /\b(exercise|exertion|ambulat\w*|walk\w*|sleep|overnight|nocturnal)\b/i.test(sat?.evidence ?? po2!.evidence);
    if (mixed(sat, (x) => (x <= 88 ? 2 : x === 89 ? 1 : 0)) || mixed(po2, (x) => (x <= 55 ? 2 : x <= 59 ? 1 : 0))) [gst, gdetail] = ["unclear", `Several values (${[...(po2?.all ?? []), ...(sat?.all ?? [])].join(", ")}) point to different groups; check which test qualifies.`];
    else if (g1 && exertion) [gst, gdetail, group] = ["unclear", `${label}, but taken during exercise or sleep, which has extra rules (exercise needs three tests in one session; sleep covers stationary equipment only).`, 1];
    else if (g1) [gst, gdetail, group] = [roomAir ? "met" : "unclear", roomAir ? `${label}: Group I.` : `${label} meets Group I, but the text doesn't say it was on room air (or on oxygen with qualifying values).`, 1];
    else if (g2) [gst, gdetail, group] = qualifier ? ["met", `${label}: Group II, with a qualifying condition documented.`, 2] : ["not_met", `${label} is in the Group II range, which also needs dependent edema, pulmonary hypertension/cor pulmonale, or hematocrit over 56%; none found.`, 2];
    else [gst, gdetail] = ["not_met", `${label} does not meet Group I or II.`];
  }
  results.push({ id: "qualifying", label: "Qualifying blood gas study (Group I or II)", status: gst, detail: gdetail, evidence: po2?.evidence ?? sat?.evidence, cites: group === 2 ? ["group2", "group2_edema", "group2_ph", "group2_dx"] : ["group1"] });

  const bySupplier = find(t, /\b(supplier|DME (company|provider)|respiratory therapist from the supplier)\b[^.]{0,60}\b(performed|tested|oximetry|test)\b|\b(performed|tested)\b[^.]{0,40}\bby (the )?supplier\b/i);
  const byQualified = find(t, /\b(performed|done|obtained|measured)\b[^.]{0,60}\b(clinic|office|hospital|laboratory|lab|IDTF|pulmonary|practitioner|physician|NP|PA)\b/i, TEST);
  results.push({
    id: "qualified_tester",
    label: "Tested by a qualified provider, not the supplier",
    status: bySupplier ? "not_met" : byQualified ? "met" : "unclear",
    detail: bySupplier ? "The test appears to have been done by the supplier, which is not acceptable." : byQualified ? "Testing by a qualified provider is documented." : "The text doesn't say who performed the test.",
    evidence: bySupplier ?? byQualified,
    cites: ["qualified_tester"],
  });

  const remoteTest = find(t, /\b(home|unsupervised|remote(ly)?)\b[^.]{0,30}\b(oximetry|test)\b/i);
  const inPerson = find(t, new RegExp(`${IN_PERSON.source}|\\b(in (the )?(clinic|office)|during (the )?(visit|appointment))\\b`, "i"), TEST);
  const overnight = /\bovernight\b/i.test(t);
  results.push({
    id: "in_person_test",
    label: "Testing done in person",
    status: remoteTest && !overnight ? "not_met" : inPerson ? "met" : "unclear",
    detail: remoteTest && !overnight ? "Unsupervised or remote home testing (other than overnight oximetry) does not qualify." : inPerson ? "Testing in person is documented." : "The text doesn't say the test was done in person.",
    evidence: remoteTest ?? inPerson,
    cites: ["in_person_test"],
  });

  const symptoms = find(t, /\b(dyspnea|shortness of breath|SOB|hypoxemi\w*|desaturat\w*|fatigue|breathless\w*)\b/i);
  const improves = !!find(t, /\b(improv\w*|benefit\w*|relie\w*|expected to help)\b/i);
  results.push({
    id: "improves",
    label: "Oxygen expected to improve the condition",
    status: symptoms && improves ? "met" : symptoms ? "unclear" : "missing",
    detail: symptoms && improves ? "Symptomatic hypoxemia with expected improvement on oxygen documented." : symptoms ? "Symptoms documented, but not that home oxygen is expected to improve the condition." : "No symptoms of hypoxemia documented.",
    evidence: symptoms,
    cites: ["improves", "symptomatic"],
  });

  results.push(...sdrResults(t));
  const ready = results.every((r) => r.status === "met");
  return {
    item: "oxygen",
    results,
    ready,
    modifier:
      gst === "met" && results.slice(0, 5).every((r) => r.status === "met")
        ? `N${group} modifier (Group ${group === 1 ? "I" : "II"}), for initial claims dated on or after April 1, 2023.${group === 2 ? " Group II also needs a repeat qualifying test between day 61 and day 90, plus a new SWO." : ""}`
        : "Do not add N1/N2: the LCD criteria are not all shown as met.",
  };
}

export const DEMO_CASES: Record<"pap" | "oxygen", string> = {
  pap: `SYNTHETIC DEMO CASE (fake patient).
Office visit 2026-09-02: in-person evaluation by the treating practitioner for suspected obstructive sleep apnea. Reports excessive daytime sleepiness and loud snoring. Hypertension on two medications. Home sleep test ordered.
Home sleep test 2026-09-16 (Type III): RDI 22 events per hour over 6.1 hours of recording, 134 events total.
Standard written order for E0601 CPAP with heated humidifier, dated 2026-09-20, signed by Dr. A. Rivera, NPI 1234567890.
Delivered on 2026-09-24; proof of delivery signed by the beneficiary. Respiratory therapist from the supplier instructed the beneficiary in the use and care of the mask and device.`,
  oxygen: `SYNTHETIC DEMO CASE (fake patient).
Pulmonary clinic visit 2026-10-03, in-person. COPD with worsening shortness of breath on exertion and fatigue.
Pulse oximetry performed in the clinic at rest on room air: SpO2 87%. Results reviewed by the treating practitioner, who expects home oxygen to improve exercise tolerance.
Standard written order for E1390 oxygen concentrator at 2 LPM continuous, dated 2026-10-03, signed by Dr. M. Chen, NPI 1098765432.
Delivery ticket signed by the beneficiary on 2026-10-06.`,
};
