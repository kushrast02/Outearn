import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Outearn — earnout review for sell-side advisers",
  description: "Verify earnout payout terms against the agreement, test a buyer action and price a proposed change.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
