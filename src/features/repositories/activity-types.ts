export type ActivityKind = "issue" | "pull";

export type ActivityItem = {
  number: number;
  title: string;
  state: "open" | "closed" | "merged";
  updatedAt: string;
  url: string;
};
