import type { Metadata } from "next";
import { CitiesClient } from "./_components/cities-client";

export const metadata: Metadata = { title: "Cities" };

export default function CitiesPage() { return <CitiesClient />; }
