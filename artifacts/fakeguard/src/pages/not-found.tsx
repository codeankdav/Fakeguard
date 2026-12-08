import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertCircle, Home, LayoutDashboard } from "lucide-react";
import { Link } from "wouter";
import { useAuth } from "@clerk/react";

export default function NotFound() {
  const { isSignedIn } = useAuth();

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md border-border">
        <CardContent className="pt-6 space-y-4">
          <div className="flex items-center gap-3">
            <AlertCircle className="h-8 w-8 text-destructive shrink-0" aria-hidden="true" />
            <div>
              <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                TrustShield
              </p>
              <h1 className="text-2xl font-bold text-foreground">404 — Page Not Found</h1>
            </div>
          </div>

          <p className="text-sm text-muted-foreground">
            The page you requested could not be found or may have been moved.
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="/">
              <Button className="gap-2">
                <Home className="h-4 w-4" />
                Return Home
              </Button>
            </Link>
            {isSignedIn && (
              <Link href="/dashboard">
                <Button variant="outline" className="gap-2">
                  <LayoutDashboard className="h-4 w-4" />
                  Dashboard
                </Button>
              </Link>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
