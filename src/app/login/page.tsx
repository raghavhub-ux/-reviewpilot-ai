import { Auth } from "@/components/auth";
export const metadata = { title: "Log in" };
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return <Auth failed={error === "callback"} expired={error === "expired"} />;
}
