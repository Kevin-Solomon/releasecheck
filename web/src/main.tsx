import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
