// Run: node --experimental-strip-types src/lib/validation.test.ts
import assert from "node:assert/strict";
import { emailError, emailSuggestion, passwordRules, passwordStrength } from "./validation.ts";

assert.equal(emailError(""), "Enter your email");
assert.match(emailError("abc") ?? "", /@/);
assert.ok(emailError("a@b"));
assert.equal(emailError("dev@company.io"), null);
assert.equal(emailSuggestion("jo@gmial.com"), "jo@gmail.com");
assert.equal(emailSuggestion("jo@hotmial.com"), "jo@hotmail.com");
assert.equal(emailSuggestion("jo@gmail.com"), null);
assert.equal(emailSuggestion("jo@mycompany.com"), null);
assert.deepEqual(passwordRules("abc12345", "x@y.com").map((r) => r.ok), [true, true, true]);
assert.deepEqual(passwordRules("jordan99", "jordan@y.com").map((r) => r.ok), [true, true, false]);
assert.equal(passwordRules("short1", "").every((r) => r.ok), false);
assert.equal(passwordStrength("Abcdefgh1234!"), 4);
console.log("validation.ts: all assertions passed");

import { carcError, icdError, identifierHint, requiredText, serviceCodeError, stateError } from "./validation.ts";
assert.equal(serviceCodeError("E0601"), null);
assert.equal(serviceCodeError("e0601"), null);
assert.ok(serviceCodeError("E06"));
assert.equal(icdError("G47.33"), null);
assert.equal(icdError("G4733"), "Add the dot: G47.33");
assert.ok(icdError("U07.1")); // U codes are reserved: the server rejects them too
assert.equal(carcError("CO-50"), null);
assert.equal(carcError("197"), null);
assert.ok(carcError("denied!"));
assert.equal(stateError("tx"), null);
assert.ok(stateError("ZZ"));
assert.equal(requiredText("  ", "service"), "Enter the service");
assert.match(identifierHint("MBI 1EG4-TE5-MK73") ?? "", /Medicare number/);
assert.match(identifierHint("call 555-123-4567") ?? "", /phone/);
assert.equal(identifierHint("AHI 22 events per hour on 2026-09-12"), null);
console.log("validation.ts case-form assertions passed");

import { redactText } from "./validation.ts";
const red = redactText("MBI 1EG4-TE5-MK73, call (555) 123-4567, DOB: 04/12/1950, jo@clinic.org. AHI 22 on 2026-09-16.");
assert.equal(red.count, 4);
assert.ok(!/1EG4|123-4567|04\/12\/1950|jo@clinic/.test(red.text));
assert.match(red.text, /AHI 22 on 2026-09-16/);
console.log("validation.ts redaction assertions passed");
