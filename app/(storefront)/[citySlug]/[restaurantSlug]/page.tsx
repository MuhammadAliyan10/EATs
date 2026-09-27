export default async function RestaurantMenuPage({
  params,
}: {
  params: Promise<{ citySlug: string; restaurantSlug: string }>;
}) {
  const { restaurantSlug } = await params;
  return (
    <div className="p-8">
      <h1 className="text-4xl font-bold">Restaurant Menu: {restaurantSlug}</h1>
    </div>
  );
}
