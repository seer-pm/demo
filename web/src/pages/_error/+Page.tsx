import { PageHead } from "@/components/Layout/PageHead";
import { paths } from "@/lib/paths";
import { usePageContext } from "vike-react/usePageContext";

function ErrorPage() {
  const { is404 } = usePageContext();
  return (
    <div className="if-main">
      <PageHead
        title={is404 ? "Page not found" : "Something went wrong"}
        lede={
          is404 ? (
            <p>The link may be old, or the market may live on another chain.</p>
          ) : (
            <p>
              Refresh, or come back later. If it keeps happening, tell us on <a href={paths.discord()}>Discord</a>.
            </p>
          )
        }
      />
      <div className="pg-group">
        <a className="ef-btn ef-btn--primary ef-btn--pill" href="/">
          Go to home
        </a>
        <a className="ef-btn ef-btn--secondary ef-btn--pill" href="/markets">
          Browse markets
        </a>
      </div>
    </div>
  );
}

export default ErrorPage;
