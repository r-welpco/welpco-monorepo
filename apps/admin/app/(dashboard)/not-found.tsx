import { SectionReturn } from "@/components/section-return";
import { Button, Card, Flex, Heading, Text } from "@welpco/ui";
import Link from "next/link";

export default function AdminNotFound() {
  return (
    <Flex justify="center" py="8">
      <Card size="3" style={{ maxWidth: 520, width: "100%" }}>
        <Flex direction="column" gap="3">
          <Heading as="h1" size="4">Page not found</Heading>
          <Text size="2" color="gray">
            This page doesn’t exist, or the record it pointed to has been removed.
          </Text>
          <Flex align="center" wrap="wrap" gap="3">
            <SectionReturn />
            <Button asChild>
              <Link href="/">Go to dashboard</Link>
            </Button>
          </Flex>
        </Flex>
      </Card>
    </Flex>
  );
}
