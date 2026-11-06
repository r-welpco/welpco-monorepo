import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ApiClientError } from "@welpco/api-client";
import {
  Button,
  Callout,
  FORM_SPACING,
  Heading,
  Screen,
  Text,
  TextField,
  type TextFieldRef,
} from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";

type FieldErrors = { email?: string; password?: string };

function emailError(email: string): string | undefined {
  const trimmed = email.trim();
  if (!trimmed) return "Enter your email";
  if (!trimmed.includes("@")) return "Email must include an @";
  return undefined;
}

/** Bible §16.2: validate on blur and on submit, never per keystroke. */
function validate(email: string, password: string): FieldErrors {
  return {
    email: emailError(email),
    password: password ? undefined : "Enter your password",
  };
}

export default function LoginScreen() {
  const { signIn } = useAuth();
  const passwordRef = useRef<TextFieldRef>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (submitting) return;
    const errors = validate(email, password);
    setFieldErrors(errors);
    setFormError(null);
    if (errors.email || errors.password) return;

    setSubmitting(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setFormError(messageFor(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen centered>
      <View style={styles.header}>
        <Heading size="7">Welcome back</Heading>
        <Text color="muted">Sign in to continue.</Text>
      </View>

      {formError ? <Callout tone="danger">{formError}</Callout> : null}

      <View style={styles.fields}>
        <TextField
          label="Email"
          required
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            // Editing clears the stale message; re-validation waits for blur/submit.
            setFieldErrors((prev) => ({ ...prev, email: undefined }));
          }}
          onBlur={() => {
            if (email) setFieldErrors((prev) => ({ ...prev, email: emailError(email) }));
          }}
          error={fieldErrors.email}
          placeholder="you@example.com"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="username"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <TextField
          ref={passwordRef}
          label="Password"
          required
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            setFieldErrors((prev) => ({ ...prev, password: undefined }));
          }}
          error={fieldErrors.password}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={handleSubmit}
        />
      </View>

      {/* Screen's 16pt gap is FORM_SPACING.submitGap between fields and submit. */}
      <Button onPress={handleSubmit} loading={submitting}>
        Sign in
      </Button>
    </Screen>
  );
}

function messageFor(err: unknown): string {
  if (err instanceof ApiClientError) {
    if (err.statusCode === 401) return "That email and password don't match. Try again.";
    if (err.statusCode === 429) return "Too many attempts. Wait a few minutes, then try again.";
    if (err.statusCode === 0) return "Can't reach Welpco. Check your connection and try again.";
    return err.message;
  }
  return "Sign-in failed. Try again.";
}

const styles = StyleSheet.create({
  header: { gap: FORM_SPACING.titleGap },
  fields: { gap: FORM_SPACING.fieldGap },
});
