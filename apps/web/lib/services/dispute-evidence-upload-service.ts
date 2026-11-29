// Re-export of the shared service; importing the web client wires auth first.
import "@/lib/api/client";

export * from "@welpco/api-client/services/dispute-evidence-upload-service";
