export const adminQueryKeys = {
  tenant: (restaurantId: string) => ["admin", restaurantId] as const,
  reviews: (restaurantId: string, unansweredOnly: boolean, page: number) =>
    ["admin", restaurantId, "reviews", { unansweredOnly, page }] as const,
  reviewsRoot: (restaurantId: string) => ["admin", restaurantId, "reviews"] as const,
};
