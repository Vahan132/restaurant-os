"use client";

import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/app-shell";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  Field,
  Input,
  Skeleton,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/errors";
import {
  useEmailSettings,
  useSendTestEmail,
  useUpdateEmailSettings,
} from "@/lib/account-email-api";
import { useAuthStore } from "@/stores/auth-store";

function formatDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString() : "—";
}

export default function EmailSettingsPage() {
  const toast = useToast();
  const me = useAuthStore((s) => s.platformUser);
  const { data, isLoading, isError, error, refetch } = useEmailSettings();
  const update = useUpdateEmailSettings();
  const sendTest = useSendTestEmail();

  const [apiKey, setApiKey] = useState("");
  const [fromName, setFromName] = useState("");
  const [noReply, setNoReply] = useState("");
  const [support, setSupport] = useState("");
  const [testTo, setTestTo] = useState("");

  useEffect(() => {
    if (!data) return;
    setFromName(data.fromName);
    setNoReply(data.noReplyEmail);
    setSupport(data.supportEmail);
    setTestTo((v) => v || me?.email || data.supportEmail);
  }, [data, me?.email]);

  if (isLoading) {
    return (
      <div>
        <PageHeader title="Email" description="Outbound email through Resend." />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (isError || !data) {
    return <ErrorState message={getErrorMessage(error, "Could not load email settings")} onRetry={() => refetch()} />;
  }

  const keySource = data.apiKeyConfigured
    ? `Saved key ending in …${data.apiKeyLast4}`
    : data.envKeyPresent
      ? "Using RESEND_API_KEY from the server environment"
      : "No key yet — emails are only written to the server log";

  const sending = data.apiKeyConfigured ? data.enabled : data.envKeyPresent;

  async function save() {
    try {
      await update.mutateAsync({
        apiKey: apiKey.trim() || undefined,
        fromName: fromName.trim(),
        noReplyEmail: noReply.trim(),
        supportEmail: support.trim(),
      });
      setApiKey("");
      toast.success("Email settings saved");
    } catch (err) {
      toast.error("Could not save", getErrorMessage(err));
    }
  }

  async function toggle(enabled: boolean) {
    try {
      await update.mutateAsync({ enabled });
      toast.success(enabled ? "Email sending turned on" : "Email sending turned off");
    } catch (err) {
      toast.error("Could not update", getErrorMessage(err));
    }
  }

  async function removeKey() {
    try {
      await update.mutateAsync({ clearApiKey: true, enabled: false });
      toast.success("API key removed");
    } catch (err) {
      toast.error("Could not remove the key", getErrorMessage(err));
    }
  }

  async function test() {
    try {
      const r = await sendTest.mutateAsync(testTo.trim());
      if (r.ok) toast.success("Test email sent", `Check the inbox of ${testTo.trim()}.`);
      else toast.error("Test email failed", r.error ?? undefined);
    } catch (err) {
      toast.error("Test email failed", getErrorMessage(err));
    }
  }

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Email"
        description="Signup confirmations and password resets are sent through Resend from these addresses."
      />

      <Card className="mb-6">
        <CardHeader
          title="Status"
          action={
            data.apiKeyConfigured ? (
              <Button
                size="sm"
                variant={data.enabled ? "secondary" : "primary"}
                loading={update.isPending}
                onClick={() => toggle(!data.enabled)}
              >
                {data.enabled ? "Turn off" : "Turn on"}
              </Button>
            ) : null
          }
        />
        <CardBody className="space-y-2 text-sm">
          <p>
            <span
              className={[
                "mr-2 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
                sending ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-600",
              ].join(" ")}
            >
              {sending ? "Sending" : "Not sending"}
            </span>
            {keySource}
          </p>
          <p className="text-gray-500">
            Last test: {formatDate(data.lastTestAt)}
            {data.lastTestOk === true ? " · OK" : ""}
            {data.lastTestOk === false ? ` · failed: ${data.lastTestError ?? "unknown error"}` : ""}
          </p>
          {!data.encryptionAvailable ? (
            <p className="rounded-md bg-yellow-50 p-3 text-yellow-900">
              FISCAL_MASTER_KEK is not set on the server, so an API key can&apos;t be stored here.
              Add it to the server .env (<code>openssl rand -hex 32</code>) and restart the API, or
              set <code>RESEND_API_KEY</code> instead.
            </p>
          ) : null}
        </CardBody>
      </Card>

      <Card className="mb-6">
        <CardHeader title="Resend" />
        <CardBody className="space-y-4">
          <Field
            label="API key"
            htmlFor="apiKey"
            hint={
              data.apiKeyConfigured
                ? "Leave blank to keep the saved key. Paste a new one to replace it."
                : "Create one in Resend → API Keys. Sending access is enough for emails; the Mailbox (reading inbox and sent mail) needs Full access. It starts with re_."
            }
          >
            <Input
              id="apiKey"
              type="password"
              autoComplete="off"
              placeholder={data.apiKeyConfigured ? `re_••••••••${data.apiKeyLast4}` : "re_…"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              disabled={!data.encryptionAvailable}
            />
          </Field>
          <Field label="Sender name" htmlFor="fromName">
            <Input id="fromName" value={fromName} onChange={(e) => setFromName(e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Automated emails from"
              htmlFor="noReply"
              hint="Signup confirmation, password reset."
            >
              <Input id="noReply" type="email" value={noReply} onChange={(e) => setNoReply(e.target.value)} />
            </Field>
            <Field label="Support address" htmlFor="support" hint="Reply-to for automated emails.">
              <Input id="support" type="email" value={support} onChange={(e) => setSupport(e.target.value)} />
            </Field>
          </div>
          <p className="text-xs text-gray-500">
            Both addresses must be on a domain verified in Resend (artrestos.am).
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={save} loading={update.isPending}>
              Save
            </Button>
            {data.apiKeyConfigured ? (
              <Button variant="secondary" onClick={removeKey} disabled={update.isPending}>
                Remove key
              </Button>
            ) : null}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Send a test email" />
        <CardBody className="space-y-3">
          <p className="text-sm text-gray-500">
            Sent from the support address, even while sending is turned off.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
            <Button
              variant="secondary"
              onClick={test}
              loading={sendTest.isPending}
              disabled={!testTo.trim() || (!data.apiKeyConfigured && !data.envKeyPresent)}
            >
              Send test
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
