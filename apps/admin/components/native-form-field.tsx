import { Flex, Text } from "@welpco/ui";

/**
 * Native controls get their look from the shared rule in `globals.css`, so
 * these helpers only add the class and a sensible minimum width.
 */
const nativeControlProps = { className: "admin-input", style: { minWidth: 140 } satisfies React.CSSProperties };

export function NativeFormField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Flex direction="column" gap="1">
      <Text as="label" size="2" weight="medium">
        {label}
      </Text>
      {children}
    </Flex>
  );
}

export function nativeSelectProps(): React.SelectHTMLAttributes<HTMLSelectElement> {
  return { ...nativeControlProps };
}

export function nativeInputProps(): React.InputHTMLAttributes<HTMLInputElement> {
  return { ...nativeControlProps, style: { minWidth: 180 } };
}
