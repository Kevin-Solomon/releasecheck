import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createBrowserRouter } from "react-router";
import "./index.css";
import { Layout } from "./Layout";
import { ReleaseListPage } from "./ReleaseListPage";
import { NewReleasePage, ReleasePage } from "./ReleasePage";

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: "/", element: <ReleaseListPage /> },
      { path: "/releases/new", element: <NewReleasePage /> },
      { path: "/releases/:id", element: <ReleasePage /> },
      { path: "*", element: <p className="p-6">Page not found.</p> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
