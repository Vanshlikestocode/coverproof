/** Illustrative denials for the "try a sample" buttons. Codes are real; the clinical facts are synthetic. */
export type CaseForm = {
  title: string;
  state: string;
  service: string;
  service_code: string;
  diagnosis: string;
  diagnosis_code: string;
  denial_code: string;
  denial_reason: string;
  facts: string[];
};

export const EMPTY_CASE: CaseForm = {
  title: "",
  state: "",
  service: "",
  service_code: "",
  diagnosis: "",
  diagnosis_code: "",
  denial_code: "",
  denial_reason: "",
  facts: [""],
};

export const SAMPLES: { label: string; form: CaseForm }[] = [
  {
    label: "CPAP for sleep apnea",
    form: {
      title: "CPAP denial: obstructive sleep apnea",
      state: "OH",
      service: "Positive airway pressure device (CPAP)",
      service_code: "E0601",
      diagnosis: "Obstructive sleep apnea (adult)",
      diagnosis_code: "G47.33",
      denial_code: "CO-50",
      denial_reason: "Not medically necessary: sleep test results not documented",
      facts: [
        "In-person clinical evaluation by the treating practitioner before the sleep test.",
        "Home sleep test: AHI of 22 events per hour with 148 events recorded.",
        "Beneficiary received instruction in the proper use and care of the device.",
      ],
    },
  },
  {
    label: "Home oxygen",
    form: {
      title: "Home oxygen denial: chronic hypoxemia",
      state: "TX",
      service: "Home oxygen concentrator",
      service_code: "E1390",
      diagnosis: "Chronic respiratory failure with hypoxia",
      diagnosis_code: "J96.11",
      denial_code: "CO-50",
      denial_reason: "Qualifying blood gas study not supplied",
      facts: [
        "Arterial oxygen saturation of 87 percent at rest on room air, measured during an in-person visit.",
        "Oxygen saturation test performed while the beneficiary was in a chronic stable state.",
      ],
    },
  },
  {
    label: "Glucose monitor",
    form: {
      title: "CGM denial: insulin-treated diabetes",
      state: "CA",
      service: "Continuous glucose monitor",
      service_code: "E2103",
      diagnosis: "Type 2 diabetes mellitus with hyperglycemia",
      diagnosis_code: "E11.65",
      denial_code: "CO-50",
      denial_reason: "Coverage criteria not met",
      facts: [
        "The beneficiary has diabetes and is treated with insulin.",
        "In-person visit with the treating practitioner within the 6 months before ordering the monitor.",
      ],
    },
  },
];
