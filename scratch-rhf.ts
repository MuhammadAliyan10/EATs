import { z } from "zod";
import { useForm, Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

const restaurantSchema = z.object({
  logoUrl: z.string().nullable().optional(),
  features: z.object({ qr: z.boolean() }),
});

type FormValues = z.infer<typeof restaurantSchema>;

const typedResolver: Resolver<FormValues> = async (values, context, options) => {
  return zodResolver(restaurantSchema)(values, context, options);
};

function Test() {
  const form = useForm<FormValues>({
    resolver: typedResolver,
  });
  
  const c = form.control;
  c._defaultValues.features; // Should be strongly typed
}
