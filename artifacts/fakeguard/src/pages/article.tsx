import { useRoute } from "wouter";
import { Link } from "wouter";
import { useAuth } from "@clerk/react";
import { useGetArticle, useGetArticleVerification } from "@workspace/api-client-react";
import { AnalysisResult } from "@/components/analysis-result";
import { Skeleton } from "@/components/ui/skeleton";
import { ReportFrame } from "@/components/report/report-frame";
import { Button } from "@/components/ui/button";

export default function ArticlePage() {
  const [, params] = useRoute("/articles/:id");
  const articleId = params?.id ? parseInt(params.id, 10) : 0;
  const { isLoaded, isSignedIn, userId } = useAuth();

  const { data: article, isLoading, isError } = useGetArticle(
    articleId,
    { query: { enabled: Boolean(isLoaded && isSignedIn && articleId), queryKey: ["legacy-article-detail", userId ?? "guest", articleId] } }
  );
  const { data: verificationResponse, isLoading: verificationLoading, isError: verificationError, error: verificationFailure } = useGetArticleVerification(
    articleId,
    { query: { enabled: Boolean(isLoaded && isSignedIn && articleId), queryKey: ["article-verification", userId ?? "guest", articleId] } },
  );

  if (isLoading) {
    return (
      <div className="space-y-8 animate-pulse">
        <div className="h-10 w-24 bg-muted rounded-md mb-6" />
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <Skeleton className="h-64 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (isError || !article) {
    return (
      <div className="text-center py-20">
        <h2 className="text-2xl font-bold mb-2">Analysis Not Found</h2>
        <p className="text-muted-foreground mb-6">The record you are looking for does not exist or you don't have access.</p>
        <Link href="/dashboard">
          <Button>Return to Dashboard</Button>
        </Link>
      </div>
    );
  }

  const reportArticle = verificationResponse?.verification ? { ...article, verification: verificationResponse } : article;
  return (
    <ReportFrame modality={article.url ? "URL / article" : "Text"} title={article.title || "Article analysis"} analysisId={String(article.id)} createdAt={article.analyzedAt} executionStatus="completed">
        <AnalysisResult
        article={reportArticle}
        verificationLoading={verificationLoading}
        verificationError={verificationError && (verificationFailure?.data as { code?: string } | undefined)?.code !== "VERIFICATION_NOT_FOUND"}
        showSubmittedContent
      />
    </ReportFrame>
  );
}
