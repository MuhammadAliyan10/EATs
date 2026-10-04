import type { ReactNode } from "react";

interface RestaurantSectionHeadingProps {
  id: string;
  title: string;
  description?: string;
  icon?: ReactNode;
}

export function RestaurantSectionHeading({ id, title, description, icon }: RestaurantSectionHeadingProps) {
  return <div className="min-w-0">
    <div className="flex items-center gap-2">{icon}<h2 id={id} className="text-xl font-semibold leading-7 tracking-tight">{title}</h2></div>
    {description ? <p className="mt-1 text-sm leading-5 text-muted-foreground">{description}</p> : null}
  </div>;
}
