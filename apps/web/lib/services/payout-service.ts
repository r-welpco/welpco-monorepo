// Re-export of the shared service; importing the web client wires auth first.
import "@/lib/api/client";

export {
  getWelperEarnings,
  type WelperEarningItem,
  type WelperEarningStatus,
  type WelperEarningsResponse,
  type WelperEarningsSummary,
} from "@welpco/api-client/services/stripe-connect-service";
