import { useRef, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";

export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Reset Password — Nexus Console" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  validateSearch: (search) => ({
    token: typeof search.token === "string" ? search.token.trim() : "",
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const { token } = Route.useSearch();
  const navigate = Route.useNavigate();
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const backToLogin = () => navigate({ to: "/login", replace: true });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || sending.current) return;
    const form = event.currentTarget;
    const password = form.elements.namedItem("newPassword") as HTMLInputElement;
    const confirm = form.elements.namedItem("confirmPassword") as HTMLInputElement;
    if (password.value !== confirm.value) {
      toast.error("Passwords must match");
      return;
    }
    sending.current = true;
    setBusy(true);
    try {
      const request = apiClient.post<{ message: string }>("/auth/reset-password", {
        token,
        password: password.value,
      });
      form.reset();
      const result = await request;
      toast.success(result.message);
      void backToLogin();
    } catch (error) {
      toast.error("Could not reset password", {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !sending.current) void backToLogin();
      }}
    >
      <DialogContent className="card-elevated max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle>Reset Password</DialogTitle>
          <DialogDescription>
            {token
              ? "Choose a new password for your Nexus Admin account."
              : "Open your password reset link to continue."}
          </DialogDescription>
        </DialogHeader>
        {token ? (
          <form method="post" onSubmit={submit} className="space-y-4">
            <label className="block text-sm">
              New password
              <Input
                type="password"
                name="newPassword"
                autoComplete="new-password"
                minLength={6}
                required
              />
            </label>
            <label className="block text-sm">
              Confirm new password
              <Input
                type="password"
                name="confirmPassword"
                autoComplete="new-password"
                minLength={6}
                required
              />
            </label>
            <DialogFooter>
              <Button type="submit" disabled={busy}>
                {busy ? "Resetting…" : "Reset Password"}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <Button onClick={backToLogin}>Back to sign in</Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
