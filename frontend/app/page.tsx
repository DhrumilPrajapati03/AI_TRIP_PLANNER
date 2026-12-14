import { AuthGate } from "@/components/AuthGate";
import { connection } from "next/server";

export default async function Home() {
  await connection();
  return <AuthGate />;
}
