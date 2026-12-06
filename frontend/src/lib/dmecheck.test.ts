// Run: node --experimental-strip-types src/lib/dmecheck.test.ts
import assert from "node:assert/strict";
import { checkOxygen, checkPap, DEMO_CASES } from "./dmecheck.ts";

const st = (c: ReturnType<typeof checkPap>, id: string) => c.results.find((r) => r.id === id)!.status;

// Demo PAP case: initial criteria met, months 4+ not yet documented -> KX for months 1-3 only.
const pap = checkPap(DEMO_CASES.pap);
assert.equal(st(pap, "in_person_eval"), "met");
assert.equal(st(pap, "sleep_test"), "met");
assert.equal(st(pap, "instruction"), "met");
assert.equal(st(pap, "continued"), "missing");
assert.equal(st(pap, "swo"), "met");
assert.equal(st(pap, "pod"), "met");
assert.match(pap.modifier, /months 1 to 3/);

// Thresholds read from the LCD.
assert.equal(st(checkPap("AHI 18 events per hour, 25 events total."), "sleep_test"), "not_met"); // < 30 events
assert.equal(st(checkPap("AHI 18 events per hour."), "sleep_test"), "unclear"); // event count missing
assert.equal(st(checkPap("AHI 9 per hour with 40 events."), "sleep_test"), "not_met"); // 5-14 needs a symptom
assert.equal(st(checkPap("AHI 9 per hour with 40 events. History of stroke."), "sleep_test"), "met");
assert.equal(st(checkPap("AHI 3.5"), "sleep_test"), "not_met");
assert.equal(st(checkPap("Telehealth visit for snoring."), "in_person_eval"), "unclear");
assert.equal(st(checkPap("Used 5.2 hours per night on 82% of nights. Re-evaluation: symptoms improved."), "continued"), "met");
assert.equal(st(checkPap("Used 3 hours per night on 82% of nights."), "continued"), "not_met");
assert.equal(st(checkPap("Supplier attestation states the patient qualifies."), "supplier_statements"), "unclear");
assert.equal(st(checkPap("Order signed with a signature stamp."), "swo"), "not_met");
assert.match(checkPap("nothing here").modifier, /Do not add KX/);

// Demo oxygen case: Group I at rest on room air -> N1.
const ox = checkOxygen(DEMO_CASES.oxygen);
for (const id of ["ordered_evaluated", "qualifying", "qualified_tester", "in_person_test", "improves", "swo", "pod"]) assert.equal(st(ox, id), "met", id);
assert.match(ox.modifier, /^N1 /);
assert.ok(ox.ready);

assert.equal(st(checkOxygen("SpO2 89% on room air."), "qualifying"), "not_met"); // Group II without qualifier
assert.equal(st(checkOxygen("SpO2 89% on room air. Dependent edema noted."), "qualifying"), "met");
assert.equal(st(checkOxygen("SpO2 93% on room air."), "qualifying"), "not_met");
assert.equal(st(checkOxygen("Oximetry performed by the supplier: SpO2 85%."), "qualified_tester"), "not_met");
assert.equal(st(checkOxygen("Home oximetry SpO2 86% awake."), "in_person_test"), "not_met");
// A false "met" is the worst error: none of these may be met.
const never = (c: ReturnType<typeof checkPap>, id: string) => assert.notEqual(st(c, id), "met", `${id}: ${c.results.find((r) => r.id === id)!.evidence}`);
never(checkPap("Home sleep test ordered by Dr. Rivera, NPI 1234567890, dated 2026-09-02, signed."), "swo");
never(checkPap("Standard written order for E0601."), "swo");
never(checkPap("Standard written order not yet signed. Order date pending. NPI 1234567890."), "swo");
never(checkPap("No in-person evaluation was done."), "in_person_eval");
never(checkPap("Patient was not instructed in the use of the device."), "instruction");
never(checkPap("Proof of delivery not obtained."), "pod");
never(checkPap("AHI 9 per hour with 40 events. Denies daytime sleepiness."), "sleep_test");
never(checkPap("AHI 4 on the first test. Repeat AHI 18 with 40 events."), "sleep_test");
never(checkPap("Used 5 hours per night on 80% of nights. Re-evaluation: symptoms not improved."), "continued");
never(checkOxygen("Titrate to keep SpO2 > 88% on room air."), "qualifying");
never(checkOxygen("Target SpO2 88%. Room air."), "qualifying");
never(checkOxygen("SpO2 94% at rest on room air. SpO2 86% on room air later."), "qualifying");
never(checkOxygen("SpO2 86% on room air during exercise."), "qualifying");
never(checkOxygen("SpO2 89% on room air. No edema."), "qualifying");
never(checkOxygen("In-person visit for knee pain. SpO2 86% on room air."), "in_person_test");
never(checkOxygen("Knee surgery performed in hospital. SpO2 86% on room air."), "qualified_tester");
console.log("dmecheck.ts: all assertions passed");
