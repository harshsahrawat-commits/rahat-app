/**
 * The two responsibilities Rahat builds in (docs/school-architecture.md,
 * part 7): Class teacher and co-class teacher, each of one Section with
 * dates. They are the global rows of the vocab domain 'responsibility'
 * (migration 20260930120000); a school's own responsibilities (head of
 * department, coordinator, examination duty) are its own rows there, added
 * from the Staff page. Pure, shared by the pages and the actions.
 */

export const BUILT_IN_RESPONSIBILITIES = ["class_teacher", "co_class_teacher"] as const;

export type BuiltInResponsibility = (typeof BUILT_IN_RESPONSIBILITIES)[number];

/** Whether a code is one of the two Rahat builds in. */
export function isBuiltInResponsibility(code: string): code is BuiltInResponsibility {
  return (BUILT_IN_RESPONSIBILITIES as readonly string[]).includes(code);
}

/** The shape a responsibility's code takes in vocab: head_of_department. */
export const RESPONSIBILITY_CODE = /^[a-z][a-z0-9_]{0,39}$/;
