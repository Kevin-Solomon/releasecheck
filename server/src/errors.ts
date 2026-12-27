import { GraphQLError } from "graphql";

export const badInput = (message: string) =>
  new GraphQLError(message, { extensions: { code: "BAD_USER_INPUT" } });

export const notFound = () =>
  new GraphQLError("Release not found", { extensions: { code: "NOT_FOUND" } });
