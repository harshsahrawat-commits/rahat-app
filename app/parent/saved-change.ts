// A child's details with one saved change on them, as the family's page shows
// it before the details are read again (#1767). The next read replaces it.

import { isChildField, isHealthField, type ChildDetails, type ChildField, type FamilyParent, type ParentField } from "@/lib/parent/details";
import type { DetailChangeAsked } from "./parent-api";

const CHILD_KEYS: Record<ChildField, "fullName" | "dateOfBirth" | "fatherName" | "motherName" | "aadhaar" | "address"> = {
  full_name: "fullName",
  date_of_birth: "dateOfBirth",
  father_name: "fatherName",
  mother_name: "motherName",
  aadhaar: "aadhaar",
  address: "address",
};

const PARENT_KEYS: Record<ParentField, "name" | "phone" | "pan" | "bloodGroup"> = {
  parent_name: "name",
  parent_phone: "phone",
  parent_pan: "pan",
  parent_blood_group: "bloodGroup",
};

export function withSavedChange(details: ChildDetails, change: DetailChangeAsked): ChildDetails {
  if (change.kind === "confirm") return details;
  if (change.kind === "emergency") {
    const { position, name, relation, phone } = change;
    const others = details.emergencyContacts.filter((c) => c.position !== position);
    // An empty name takes the contact away.
    const kept = name.trim() === "" ? others : [...others, { position, name, relation: relation ?? "", phone: phone ?? "" }];
    return { ...details, emergencyContacts: kept.sort((a, b) => a.position - b.position) };
  }
  if (change.kind === "health") {
    return isHealthField(change.field) ? { ...details, health: { ...details.health, [change.field]: change.value } } : details;
  }
  // The child's name always holds something; a refused empty one never gets here.
  if (isChildField(change.field)) return { ...details, [CHILD_KEYS[change.field]]: change.value };
  const key = PARENT_KEYS[change.field as ParentField];
  return { ...details, parents: details.parents.map((p): FamilyParent => (p.id === change.parent ? { ...p, [key]: change.value } : p)) };
}
