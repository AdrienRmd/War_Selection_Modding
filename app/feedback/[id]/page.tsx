import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { FEEDBACK_ID_PATTERN, feedbackView } from "@/lib/feedback-server";
import { makeT, type CatalogLocale } from "@/lib/i18n/catalog";
import { requestLocale } from "@/lib/page-metadata";
import Link from "@/components/site-link";
import { ArrowLeft, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import "../../pages-ds.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = makeT((await requestLocale()) as CatalogLocale);
  return {
    title: t("feedback.detail.metaTitle"),
    // Page capability privée (l'ID non devinable est le seul accès) :
    // jamais indexable.
    robots: { index: false, follow: false },
    other: { "X-Robots-Tag": "noindex" },
  };
}

/** Page de suivi /feedback/<id> (migration 0027) — vue « capability » :
 *  l'ID court non devinable donné au visiteur à l'envoi est la SEULE clé
 *  d'accès (aucun listing public). Montre le message, ses captures et la
 *  réponse admin le cas échéant. */
export default async function FeedbackDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view = FEEDBACK_ID_PATTERN.test(id) ? await feedbackView(id) : null;
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        {view ? (
          <section aria-labelledby="pg-feedback-detail" className="feedback-detail">
            <p className="ds-eyebrow">
              <Tk k="feedback.detail.eyebrow" />
            </p>
            <div className="feedback-detail-head" id="pg-feedback-detail">
              <h1>
                <Tk k="feedback.detail.title" vars={{ id: view.id }} />
              </h1>
              <span className="feedback-status" data-status={view.status}>
                <Tk k={`feedback.status.${view.status}` as "feedback.status.new" | "feedback.status.read" | "feedback.status.answered"} />
              </span>
            </div>
            <div className="feedback-meta">
              <span>{view.authorName}</span>
              <span aria-hidden="true">·</span>
              <span>
                <Tk k="feedback.detail.submittedOn" vars={{ date: view.createdAt.slice(0, 16).replace("T", " ") }} />
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <Tk k={`feedback.kind.${view.kind}` as "feedback.kind.suggestion" | "feedback.kind.question"} />
              </span>
            </div>
            <p className="feedback-detail-body">{view.body}</p>
            {view.imageCount > 0 && (
              <section aria-labelledby="pg-feedback-images">
                <h2 id="pg-feedback-images" className="pg-section-title">
                  <Tk k="feedback.detail.imagesTitle" />
                </h2>
                <ul className="feedback-images">
                  {Array.from({ length: view.imageCount }, (_, i) => i + 1).map((n) => (
                    <li key={n}>
                      <a href={`/api/feedback/${view.id}/image/${n}`} target="_blank" rel="noopener noreferrer">
                        <img
                          src={`/api/feedback/${view.id}/image/${n}`}
                          alt=""
                          loading="lazy"
                          width={320}
                          height={240}
                        />
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <div className="feedback-reply">
              <h3>
                <Tk k="feedback.detail.replyTitle" />
              </h3>
              {view.adminReply ? (
                <>
                  <p>{view.adminReply}</p>
                  {view.adminRepliedAt && (
                    <p className="feedback-reply-empty">
                      <Tk
                        k="feedback.detail.repliedOn"
                        vars={{ date: view.adminRepliedAt.slice(0, 16).replace("T", " ") }}
                      />
                    </p>
                  )}
                </>
              ) : (
                <p className="feedback-reply-empty">
                  <Tk k="feedback.detail.replyEmpty" />
                </p>
              )}
            </div>
            <p>
              <Link href="/feedback" className="feedback-back">
                <ArrowLeft size={14} aria-hidden="true" /> <Tk k="feedback.detail.back" />
              </Link>
            </p>
          </section>
        ) : (
          <section aria-labelledby="pg-feedback-notfound" className="feedback-detail">
            <p className="ds-eyebrow">
              <MessageCircle size={16} aria-hidden="true" /> <Tk k="feedback.detail.eyebrow" />
            </p>
            <h1 id="pg-feedback-notfound">
              <Tk k="feedback.detail.notFoundTitle" />
            </h1>
            <p className="feedback-reply-empty">
              <Tk k="feedback.detail.notFoundLead" />
            </p>
            <p>
              <Link href="/feedback">
                <ArrowLeft size={14} aria-hidden="true" /> <Tk k="feedback.detail.back" />
              </Link>
            </p>
          </section>
        )}
      </main>
      <AtlasFooter />
    </>
  );
}
