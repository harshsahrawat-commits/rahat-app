import { identityFields, type ChildRecord } from "./parent-view";
import { PARENT_COPY } from "./copy";

/**
 * The child's identity record: the fields a family holds the pen on.
 *
 * READ-ONLY IN THIS SLICE. The two-button correction flow arrives later, and
 * the line under the record says so plainly rather than leaving a parent
 * hunting for an edit button that is not there.
 *
 * THE SCHOOL NAME IS PASSED IN, from the family list: the single-child response
 * carries a school id and no name, and turning an id into a name is exactly the
 * read a parent has no policy for.
 */
export default function DetailsSection({
  child,
  schoolName,
}: {
  child: ChildRecord;
  schoolName: string | null;
}) {
  return (
    <section aria-labelledby="details-heading">
      <h2
        id="details-heading"
        className="font-heading font-semibold text-text text-[22px] sm:text-[24px] leading-[1.2] tracking-tight"
      >
        {PARENT_COPY.family.details}
      </h2>

      <dl className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-x-8 gap-y-5">
        {identityFields(child, schoolName).map((field) => (
          <div key={field.label}>
            <dt className="text-muted text-[13px]">{field.label}</dt>
            <dd className="mt-1 text-text text-[16px]">{field.value}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-8 text-muted text-[15px] leading-[1.6] max-w-[52ch]">
        {PARENT_COPY.family.correction}
      </p>
    </section>
  );
}
