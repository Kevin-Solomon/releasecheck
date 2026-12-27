import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createRelease,
  deleteRelease,
  fetchRelease,
  fetchReleases,
  fetchSteps,
  updateRelease,
  type ReleaseInput,
  type ReleaseSummary,
} from "./api";

const LIST = ["releases"];
const releaseKey = (id: string) => ["release", id];

export function useReleases() {
  return useInfiniteQuery({
    queryKey: LIST,
    queryFn: ({ pageParam }) => fetchReleases(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => (page.hasNextPage ? page.endCursor : undefined),
    // A release whose date just changed can turn up on two pages.
    select: ({ pages }) => [
      ...new Map<string, ReleaseSummary>(pages.flatMap((page) => page.nodes.map((node) => [node.id, node]))).values(),
    ],
  });
}

// Always loaded fresh when a form opens, then left alone so edits aren't disturbed.
export function useRelease(id: string) {
  return useQuery({ queryKey: releaseKey(id), queryFn: () => fetchRelease(id), staleTime: Infinity, gcTime: 0 });
}

export function useSteps() {
  return useQuery({ queryKey: ["steps"], queryFn: fetchSteps, staleTime: Infinity });
}

export function useCreateRelease() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createRelease,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: LIST }),
  });
}

export function useUpdateRelease(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: ReleaseInput) => updateRelease(id, changes),
    onSuccess: (release) => {
      queryClient.setQueryData(releaseKey(id), release);
      return queryClient.invalidateQueries({ queryKey: LIST });
    },
  });
}

export function useDeleteRelease() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteRelease,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: LIST }),
  });
}
