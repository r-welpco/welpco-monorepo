import { Illustration } from "@/components/illustration";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { Redirect } from "expo-router";
import {
  Avatar,
  Badge,
  Banner,
  BottomBar,
  Button,
  Callout,
  Checkbox,
  Chip,
  ChipRow,
  ChoiceCard,
  ChoiceGroup,
  CodeInput,
  confirmAction,
  DateField,
  Divider,
  EmptyState,
  Heading,
  Icon,
  IconButton,
  LIST_ICON_INSET,
  ListItem,
  ListSection,
  PasswordField,
  PhoneField,
  PhotoAddTile,
  PhotoTile,
  ProgressBar,
  RatingStars,
  Screen,
  SearchField,
  SearchFieldButton,
  SectionHeader,
  SegmentedControl,
  Select,
  Sheet,
  Skeleton,
  SkeletonListItem,
  SkeletonText,
  SPACE,
  Stat,
  StepHeader,
  Text,
  TextArea,
  TextField,
  TextLink,
  TimeField,
  ToastProvider,
  useToast,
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
  // The app root doesn't mount a ToastProvider yet; the gallery brings its own.
  return (
    <ToastProvider>
      <Gallery />
    </ToastProvider>
  );
}

const STRENGTH_LABELS = ["", "Weak", "Fair", "Good", "Strong"] as const;
const SAMPLE_PHOTO = "https://picsum.photos/seed/welpco-kitchen/300/300";
const SAMPLE_FACE = "https://i.pravatar.cc/200?img=47";

type Tab = "upcoming" | "past";
type Category = "cleaning" | "moving" | "care" | "errands";

function Gallery() {
  const toast = useToast();
  const [showErrors, setShowErrors] = useState(false);
  const [password, setPassword] = useState("");
  const [bio, setBio] = useState("");
  const [code, setCode] = useState("");
  const [completed, setCompleted] = useState<string | null>(null);
  const [country, setCountry] = useState("CA");
  const [phone, setPhone] = useState("");
  const [dob, setDob] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [province, setProvince] = useState<string | null>(null);
  const [tos, setTos] = useState(false);
  const [role, setRole] = useState<"customer" | "welper" | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("upcoming");
  const [categories, setCategories] = useState<Category[]>(["cleaning"]);
  const [query, setQuery] = useState("");
  const [rating, setRating] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [progress, setProgress] = useState(0.4);
  const [bannerVisible, setBannerVisible] = useState(true);
  const [photos, setPhotos] = useState([
    { id: "a", status: "idle" as const },
    { id: "b", status: "uploading" as const },
    { id: "c", status: "error" as const },
  ]);

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 2500);
    return () => clearTimeout(t);
  }, []);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 1200);
  }, []);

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

  const toggleCategory = (c: Category) =>
    setCategories((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]));

  async function cancelBooking() {
    const ok = await confirmAction({
      title: "Cancel this booking?",
      message: "Maria will be notified. You won't be charged because it's more than 24 hours away.",
      confirmLabel: "Cancel booking",
      cancelLabel: "Keep booking",
      destructive: true,
    });
    toast.show(ok ? { message: "Booking cancelled", tone: "success" } : { message: "Booking kept" });
  }

  return (
    <Screen
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      footer={
        <BottomBar summary="Total $96.00 · 2 hours">
          <Button onPress={() => toast.show({ message: "Booking request sent", tone: "success" })}>
            Request booking
          </Button>
        </BottomBar>
      }
    >
      <StepHeader current={2} total={3} stepLabel="Step 2 of 3" onBack={() => {}} backLabel="Back" />
      <Heading size="7">Kit gallery</Heading>
      <Button variant="soft" onPress={() => setShowErrors((v) => !v)}>
        {showErrors ? "Hide errors" : "Show errors"}
      </Button>

      <Section title="Search">
        <SearchFieldButton
          size="4"
          placeholder="What do you need help with?"
          onPress={() => toast.show({ message: "Would open the search screen", icon: "search" })}
        />
        <SearchField
          value={query}
          onChangeText={setQuery}
          onSubmit={(q) => toast.show({ message: `Searching “${q}”`, tone: "info" })}
          placeholder="Search services"
          clearLabel="Clear search"
        />
        <ChipRow accessibilityLabel="Categories">
          {(["cleaning", "moving", "care", "errands"] as const).map((c) => (
            <Chip
              key={c}
              label={c[0].toUpperCase() + c.slice(1)}
              selected={categories.includes(c)}
              onPress={() => toggleCategory(c)}
            />
          ))}
          <Chip label="Filters" icon="options-outline" count={2} onPress={() => {}} />
        </ChipRow>
      </Section>

      <Section title="Segmented control">
        <SegmentedControl
          accessibilityLabel="Booking status"
          value={tab}
          onChange={setTab}
          segments={[
            { value: "upcoming", label: "Upcoming", count: 3 },
            { value: "past", label: "Past" },
          ]}
        />
      </Section>

      <Section title="Lists">
        <SectionHeader title="Next booking" actionLabel="See all" onAction={() => {}} />
        <ListSection>
          <ListItem
            leading={<Avatar name="Maria Lopez" uri={SAMPLE_FACE} verified verifiedLabel="verified" decorative />}
            title="Deep clean · Maria L."
            subtitle="Sat, Nov 14 · 9:00 a.m. – 12:00 p.m."
            trailing={<Badge tone="warning">Pending</Badge>}
            onPress={() => {}}
          />
          <ListItem
            leading={<Avatar name="Jean Tremblay" decorative />}
            title="Moving help · Jean T."
            subtitle="Tue, Nov 17 · 1:00 p.m."
            trailing={<Badge tone="success" icon="checkmark">Accepted</Badge>}
            onPress={() => {}}
          />
        </ListSection>
        <ListSection header="Account" footer="Changes apply on your next booking." separatorInset={LIST_ICON_INSET}>
          <ListItem icon="person" title="Profile" onPress={() => {}} />
          <ListItem icon="location" iconColor="info" title="Address" value="Montréal, QC" onPress={() => {}} />
          <ListItem icon="card" iconColor="warning" title="Payment methods" value="Visa •• 4242" onPress={() => {}} />
          <ListItem icon="language" iconColor="neutral" title="Language" value="English" onPress={() => {}} />
          <ListItem icon="log-out" iconColor="danger" title="Sign out" destructive chevron={false} onPress={cancelBooking} />
        </ListSection>
      </Section>

      <Section title="Badges">
        <View style={styles.wrap}>
          <Badge tone="warning">Pending</Badge>
          <Badge tone="info">In progress</Badge>
          <Badge tone="success" icon="checkmark">Accepted</Badge>
          <Badge tone="danger">Cancelled</Badge>
          <Badge>Completed</Badge>
          <Badge size="1" tone="info">Compact</Badge>
        </View>
      </Section>

      <Section title="Avatars">
        <View style={styles.wrapCenter}>
          <Avatar name="Maria Lopez" uri={SAMPLE_FACE} size="5" verified verifiedLabel="verified" />
          <Avatar name="Jean Tremblay" size="5" />
          <Avatar name="Aïcha Benali" size="4" />
          <Avatar name="Sam" size="3" />
          <Avatar name="Broken Url" uri="https://invalid.example/x.png" size="2" />
          <Avatar name="Tiny" size="1" />
        </View>
      </Section>

      <Section title="Icons and icon buttons">
        <View style={styles.wrapCenter}>
          <Icon name="home-outline" />
          <Icon name="star" color="warning" />
          <Icon name="shield-checkmark" color="success" size={24} />
          <IconButton icon="arrow-back" accessibilityLabel="Back" />
          <IconButton icon="heart-outline" variant="soft" color="danger" accessibilityLabel="Save" />
          <IconButton icon="add" variant="solid" color="primary" accessibilityLabel="Add" />
          <IconButton icon="share-outline" size="2" variant="soft" accessibilityLabel="Share" />
        </View>
      </Section>

      <Section title="Ratings">
        <RatingStars value={4.92} locale="en-CA" countLabel="128 reviews" accessibilityLabel="Rated 4.92 out of 5, 128 reviews" />
        <RatingStars value={3.5} accessibilityLabel="Rated 3.5 out of 5" />
        <RatingStars variant="compact" value={4.8} locale="en-CA" countLabel="(36)" accessibilityLabel="Rated 4.8 out of 5, 36 reviews" />
        <RatingStars
          value={rating}
          onChange={setRating}
          starLabel={(n) => `${n} star${n === 1 ? "" : "s"}`}
          accessibilityLabel="How was your Welper?"
          error={err("Pick a rating to continue")}
        />
      </Section>

      <Section title="Banners and progress">
        {bannerVisible ? (
          <Banner
            tone="primary"
            title="Finish setting up"
            message="Add a payment method so you can book in one tap."
            onPress={() => {}}
            onDismiss={() => setBannerVisible(false)}
            dismissLabel="Dismiss"
          />
        ) : null}
        <Banner
          tone="danger"
          title="Payment failed"
          message="Your card was declined. Update it to keep your booking."
          actionLabel="Update card"
          onAction={() => {}}
        />
        <ProgressBar value={progress} accessibilityLabel="Account setup" accessibilityValueText="2 of 4 steps done" />
        <ProgressBar value={1 - progress} color="warning" size="2" accessibilityLabel="Upload" />
        <Button variant="outline" color="neutral" size="2" onPress={() => setProgress((p) => (p >= 1 ? 0 : p + 0.2))}>
          Advance progress
        </Button>
      </Section>

      <Section title="Stats">
        <View style={styles.row}>
          <Stat label="Bookings" value="12" />
          <Stat label="Spent" value="$1,234" hint="Since March" />
        </View>
        <Divider />
        <Stat layout="inline" label="3 hours × $32/hr" value="$96.00" />
        <Stat layout="inline" label="Service fee" value="$4.80" />
        <Divider />
        <Stat layout="inline" label="Total" value="$100.80" emphasis />
      </Section>

      <Section title="Toasts and confirm">
        <View style={styles.wrap}>
          <Button size="2" variant="soft" onPress={() => toast.show({ message: "Saved", tone: "success" })}>
            Success
          </Button>
          <Button size="2" variant="soft" color="info" onPress={() => toast.show({ message: "Your Welper is on the way", tone: "info" })}>
            Info
          </Button>
          <Button size="2" variant="soft" color="danger" onPress={() => toast.show({ message: "Couldn't upload photo. Check your connection.", tone: "danger" })}>
            Error (sticky)
          </Button>
          <Button size="2" variant="outline" color="danger" onPress={cancelBooking}>
            Confirm…
          </Button>
        </View>
      </Section>

      <Section title="Loading">
        <Button variant="ghost" size="2" onPress={() => setLoading((v) => !v)}>
          {loading ? "Show content" : "Show skeletons"}
        </Button>
        {loading ? (
          <View accessible accessibilityLabel="Loading bookings" accessibilityState={{ busy: true }} style={styles.skeletons}>
            <Skeleton height={140} radius="large" />
            <SkeletonText lines={3} />
            <SkeletonListItem />
            <SkeletonListItem />
            <SkeletonListItem />
          </View>
        ) : (
          <EmptyState
            illustration={<Illustration name="bookings" />}
            title="No bookings yet"
            message="Your upcoming bookings will show up here."
            actionLabel="Browse services"
            onAction={() => {}}
          />
        )}
        <EmptyState compact icon="chatbubbles-outline" color="info" title="No messages" message="Messages with your Welper appear here." />
      </Section>

      <Section title="Photos">
        <View style={styles.wrap}>
          {photos.map((p, i) => (
            <PhotoTile
              key={p.id}
              uri={`${SAMPLE_PHOTO}?i=${p.id}`}
              accessibilityLabel={`Photo ${i + 1} of ${photos.length}`}
              status={p.status}
              progress={p.status === "uploading" ? 0.6 : undefined}
              onRemove={() => setPhotos((ps) => ps.filter((x) => x.id !== p.id))}
              removeLabel="Remove photo"
              onRetry={() => setPhotos((ps) => ps.map((x) => (x.id === p.id ? { ...x, status: "idle" as const } : x)))}
              retryLabel="Tap to retry"
            />
          ))}
          <PhotoAddTile
            label="Add photo"
            onPress={() => setPhotos((ps) => [...ps, { id: String(Date.now()), status: "idle" as const }])}
          />
        </View>
      </Section>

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

      <Section title="Pickers">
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
        <TimeField
          label="Start time"
          required
          value={time}
          onChange={setTime}
          placeholder="Select a time"
          locale="en-CA"
          doneLabel="Done"
          helper="15-minute steps"
          error={err("Pick a start time")}
        />
        <Select
          label="Province"
          required
          value={province}
          onChange={setProvince}
          placeholder="Select a province"
          closeLabel="Cancel"
          options={[
            { value: "QC", label: "Quebec" },
            { value: "ON", label: "Ontario" },
            { value: "BC", label: "British Columbia", description: "Service coming soon", disabled: true },
            { value: "AB", label: "Alberta" },
          ]}
          error={err("Select your province")}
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
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] },
  wrapCenter: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["3"] },
  row: { flexDirection: "row", gap: SPACE["6"] },
  skeletons: { gap: SPACE["3"] },
});
