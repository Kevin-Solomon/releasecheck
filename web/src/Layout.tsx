import { Link, Outlet } from "react-router";

export function Layout() {
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:py-12">
      <header className="mb-8 text-center sm:mb-10">
        <h1 className="text-3xl font-bold tracking-tight">
          <Link to="/">ReleaseCheck</Link>
        </h1>
        <p className="mt-1 text-muted-foreground">Your all-in-one release checklist tool</p>
      </header>
      <main className="overflow-hidden rounded-lg border">
        <Outlet />
      </main>
    </div>
  );
}
