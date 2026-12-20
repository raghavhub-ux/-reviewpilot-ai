import { Auth } from "@/components/auth";
export const metadata = { title: "Log in" };
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return <Auth failed={(await searchParams).error === "callback"} />;
}
