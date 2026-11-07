import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Redirect } from "expo-router";
import {
  Button,
  Callout,
  Checkbox,
  ChoiceCard,
  ChoiceGroup,
  CodeInput,
  DateField,
  Heading,
  PasswordField,
  PhoneField,
  Screen,
  Sheet,
  SPACE,
  StepHeader,
  Text,
  TextArea,
  TextField,
  TextLink,
} from "@welpco/ui-native";
import {
  BIO_MAX,
  phoneDialCode,
  scorePassword,
  SUPPORTED_PHONE_COUNTRIES,
} from "@welpco/validation";

/**
 * Development-only gallery for @welpco/ui-native (open `welpco-dev://dev/kit`
 * or `exp://<host>:8083/--/dev/kit`). Release builds redirect home.
 */
export default function KitGallery() {
  if (!__DEV__) return <Redirect href="/" />;
  return <Gallery />;
}

const STRENGTH_LABELS = ["", "Weak", "Fair", "Good", "Strong"] as const;

function Gallery() {
  const [showErrors, setShowErrors] = useState(false);
  const [password, setPassword] = useState("");
  const [bio, setBio] = useState("");
  const [code, setCode] = useState("");
  const [completed, setCompleted] = useState<string | null>(null);
  const [country, setCountry] = useState("CA");
  const [phone, setPhone] = useState("");
  const [dob, setDob] = useState<string | null>(null);
  const [tos, setTos] = useState(false);
  const [role, setRole] = useState<"customer" | "welper" | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const countries = useMemo(
    () =>
      SUPPORTED_PHONE_COUNTRIES.map((c) => ({
        code: c,
        dialCode: phoneDialCode(c),
        label: `${c} (${phoneDialCode(c)})`,
      })),
    [],
  );
  const score = scorePassword(password);
  const err = (message: string) => (showErrors ? message : null);
  const eighteenYearsAgo = new Date(new Date().getFullYear() - 18, new Date().getMonth(), new Date().getDate());

  return (
    <Screen>
      <StepHeader current={2} total={3} stepLabel="Step 2 of 3" onBack={() => {}} backLabel="Back" />
      <Heading size="7">Kit gallery</Heading>
      <Button variant="soft" onPress={() => setShowErrors((v) => !v)}>
        {showErrors ? "Hide errors" : "Show errors"}
      </Button>

      <Section title="Text fields">
        <TextField label="First name" required error={err("First name is required")} />
        <PasswordField
          label="Password"
          required
          value={password}
          onChangeText={setPassword}
          placeholder="At least 8 characters"
          showLabel="Show"
          hideLabel="Hide"
          strength={score ? { score, label: STRENGTH_LABELS[score] } : null}
          strengthAccessibilityLabel="Password strength"
          error={err("Password must be at least 8 characters")}
        />
        <TextArea
          label="Your bio"
          required
          value={bio}
          onChangeText={setBio}
          placeholder="What do you do, who do you do it for…"
          counter={`${bio.trim().length}/${BIO_MAX}`}
          error={err("Bio must be at least 20 characters")}
        />
      </Section>

      <Section title="Code">
        <CodeInput
          label="Verification code"
          value={code}
          onChangeText={setCode}
          onComplete={setCompleted}
          error={err("Enter the 6-digit code")}
        />
        {completed ? <Text size="2" color="muted">{`Completed: ${completed}`}</Text> : null}
      </Section>

      <Section title="Phone and date">
        <PhoneField
          label="Phone"
          required
          countries={countries}
          country={country}
          onCountryChange={setCountry}
          value={phone}
          onChangeText={setPhone}
          placeholder="555 123 4567"
          pickerTitle="Country"
          pickerCloseLabel="Done"
          error={err("Enter a valid phone number for the selected country")}
        />
        <DateField
          label="Date of birth"
          required
          value={dob}
          onChange={setDob}
          placeholder="Select a date"
          locale="en-CA"
          doneLabel="Done"
          maximumDate={new Date()}
          initialPickerDate={eighteenYearsAgo}
          helper="You must be 18 or older"
          error={err("You must be at least 18 to sign up")}
        />
      </Section>

      <Section title="Choices">
        <Checkbox
          checked={tos}
          onChange={setTos}
          accessibilityLabel="I agree to the Terms of Service"
          label={
            <Text size="2">
              I agree to the <TextLink onPress={() => setSheetOpen(true)}>Terms of Service</TextLink>
            </Text>
          }
          error={err("Accept the Terms of Service to continue")}
        />
        <ChoiceGroup accessibilityLabel="Choose your role" error={err("Pick one to continue.")}>
          <ChoiceCard
            title="Find help"
            description="Book trusted Welpers in your area for cleaning, care, errands, and more."
            selected={role === "customer"}
            onPress={() => setRole("customer")}
          />
          <ChoiceCard
            title="Become a Welper"
            description="Set your own hours, your own rates, and earn from clients who need your skills."
            selected={role === "welper"}
            onPress={() => setRole("welper")}
          />
        </ChoiceGroup>
      </Section>

      <Section title="Sheet">
        <Button variant="outline" color="neutral" onPress={() => setSheetOpen(true)}>
          Open sheet
        </Button>
        <Callout tone="info">The Turnstile check will render inside this sheet in Phase 1c.</Callout>
      </Section>

      <Sheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title="Terms of Service" closeLabel="Done">
        <View style={styles.sheetBody}>
          <Text>Sheet content goes here.</Text>
        </View>
      </Sheet>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Heading size="4">{title}</Heading>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACE["3"], marginTop: SPACE["2"] },
  sheetBody: { padding: SPACE["4"] },
});
