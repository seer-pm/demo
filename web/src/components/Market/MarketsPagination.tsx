import { EfIcon } from "@seer-pm/ui-kit";
import ReactPaginate from "react-paginate";

const cell =
  "inline-grid size-10 place-items-center rounded-row text-ui font-medium text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg";

function MarketsPagination({
  pageCount,
  handlePageClick,
  page,
}: {
  pageCount: number;
  handlePageClick: ({ selected }: { selected: number }) => void;
  page: number;
}) {
  return (
    <ReactPaginate
      breakLabel="…"
      nextLabel={<EfIcon name="chevron-right" label="Next page" />}
      onPageChange={handlePageClick}
      forcePage={page - 1}
      pageCount={pageCount}
      previousLabel={<EfIcon name="chevron-right" className="rotate-180" label="Previous page" />}
      renderOnZeroPageCount={null}
      className="flex flex-wrap items-center justify-center gap-1 font-mono"
      activeLinkClassName="!bg-surface !text-fg shadow-elev-1"
      disabledLinkClassName="opacity-40 pointer-events-none"
      pageLinkClassName={cell}
      previousLinkClassName={cell}
      nextLinkClassName={cell}
      breakLinkClassName={cell}
    />
  );
}

export default MarketsPagination;
