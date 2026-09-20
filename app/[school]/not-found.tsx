import NotFoundView from "@/components/app/NotFoundView";

// Catches notFound() raised by anything BENEATH the school layout: a class that
// was removed (classes/[id]/layout.tsx), a student or assessment that is not
// there. It renders inside the layout, so the app header stays. Without this
// file the throw climbed to the root boundary, tore the app header away and
// showed the root not-found page instead.
//
// It does not catch a wrong school in the address: a boundary never catches its
// own segment's layout, which is why that layout shows NotFoundView itself.
export default function SchoolNotFound() {
  return <NotFoundView />;
}
