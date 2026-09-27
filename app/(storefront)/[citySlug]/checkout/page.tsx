export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ citySlug: string }>;
}) {
  return (
    <div className="p-8">
      <h1 className="text-4xl font-bold">Checkout</h1>
    </div>
  );
}
