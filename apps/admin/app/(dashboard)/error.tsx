"use client";

import { Button, Card, Flex, Heading, Text } from "@welpco/ui";
import Link from "next/link";
import { useEffect } from "react";

/** Catches a page that failed to render, so the sidebar stays usable. */
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Flex justify="center" py="8">
      <Card size="3" style={{ maxWidth: 520, width: "100%" }}>
        <Flex direction="column" gap="3" role="alert">
          <Heading size="4">This page couldn’t load</Heading>
          <Text size="2" color="gray">
            Something went wrong while loading it. Try again; if it keeps happening, the API may be unavailable or your
            session may have expired.
          </Text>
          {error.digest ? (
            <Text size="1" color="gray">
              Reference: {error.digest}
            </Text>
          ) : null}
          <Flex gap="2">
            <Button onClick={reset}>Try again</Button>
            <Button asChild variant="soft" color="gray">
              <Link href="/">Go to dashboard</Link>
            </Button>
          </Flex>
        </Flex>
      </Card>
    </Flex>
  );
}
