import { Flex, Spinner, Text } from "@welpco/ui";

/** Shown while any admin page loads its data. */
export default function AdminLoading() {
  return (
    <Flex align="center" justify="center" gap="3" py="9" role="status" aria-live="polite">
      <Spinner size="3" />
      <Text size="2" color="gray">
        Loading…
      </Text>
    </Flex>
  );
}
