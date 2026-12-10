import { DisplayName } from "@/components/DisplayName";
import Button from "@/components/Form/Button";
import DropdownWrapper from "@/components/Form/DropdownWrapper";
import Input from "@/components/Form/Input";
import { Link } from "@/components/Link";
import { MarketCard } from "@/components/Market/MarketCard";
import MarketsPagination from "@/components/Market/MarketsPagination";
import { useCollectionMarkets } from "@/hooks/collections/useCollectionMarkets";
import { useCreateCollection } from "@/hooks/collections/useCreateCollection";
import { useDeleteCollection } from "@/hooks/collections/useDeleteCollection";
import { useGetCollectionById } from "@/hooks/collections/useGetCollectionById";
import { useGetCollections } from "@/hooks/collections/useGetCollections";
import { useUpdateCollection } from "@/hooks/collections/useUpdateCollection";
import { useGlobalState } from "@/hooks/useGlobalState";
import { useIsConnectedAndSignedIn } from "@/hooks/useIsConnectedAndSignedIn";
import useMarketsSearchParams from "@/hooks/useMarketsSearchParams";
import { useModal } from "@/hooks/useModal";
import { usePublicUser } from "@/hooks/usePublicUser";
import { useSignIn } from "@/hooks/useSignIn";
import { useMarkets } from "@seer-pm/react";
import { EfIcon } from "@seer-pm/ui-kit";

import { useSortAndFilterResults } from "@/hooks/useSortAndFilterResults";
import { EditIcon } from "@/lib/icons";
import { paths } from "@/lib/paths";
import { isAccessTokenExpired, isTwoStringsEqual } from "@/lib/utils";
import { checkWalletConnectCallback } from "@/lib/wallet";
import clsx from "clsx";
import { useState } from "react";
import { usePageContext } from "vike-react/usePageContext";
import { navigate } from "vike/client/router";
import { useAccount } from "wagmi";

/** Owner label for a collection someone else created; resolves that single wallet's username. */
function CollectionOwnerName({ address }: { address: string }) {
  const { data: owner } = usePublicUser(address ? { address: address as `0x${string}` } : null);
  return (
    <Link to={paths.portfolio(address, owner?.username)} className="hover:text-purple-primary">
      <DisplayName address={address} username={owner?.username} />
    </Link>
  );
}

function CollectionsPage() {
  const isAccountConnectedAndSignedIn = useIsConnectedAndSignedIn();
  const { address } = useAccount();
  const signIn = useSignIn();
  const checkWalletConnectAndSignIn = () => {
    checkWalletConnectCallback((address, chainId) => {
      if (isAccessTokenExpired(accessToken)) {
        signIn.mutateAsync({ address: address, chainId: chainId });
      }
    });
  };
  const accessToken = useGlobalState((state) => state.accessToken);
  const {
    routeParams: { id: idOrSlug },
  } = usePageContext();
  const id = idOrSlug.split("-").slice(-1)[0] || idOrSlug;
  const [input, setInput] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  let { data: collections = [] } = useGetCollections();
  collections = [{ id: "default", name: "Default", url: "default" }, ...collections];

  let { data: currentCollection } = useGetCollectionById(id === "default" ? "" : id);
  currentCollection = id === "default" ? { id: "default", name: "Default", userId: address ?? "" } : currentCollection;
  const { data: collectionMarkets } = useCollectionMarkets(id === "default" ? "" : id);
  const params = useMarketsSearchParams();
  const results = useMarkets({ ...params, marketIds: collectionMarkets, disabled: !collectionMarkets?.length });
  const {
    data,
    isLoading,
    pagination: { pageCount, handlePageClick, page },
  } = useSortAndFilterResults(results);
  const {
    Modal: AddCollectionModal,
    openModal: openAddCollectionModal,
    closeModal: closeAddCollectionModal,
  } = useModal("add-collection-modal");
  const {
    Modal: UpdateCollectionModal,
    openModal: openUpdateCollectionModal,
    closeModal: closeUpdateCollectionModal,
  } = useModal("update-collection-modal");
  const {
    Modal: DeleteCollectionModal,
    openModal: openDeleteCollectionModal,
    closeModal: closeDeleteCollectionModal,
  } = useModal("delete-collection-modal");

  const createCollection = useCreateCollection(closeAddCollectionModal);
  const updateCollection = useUpdateCollection(closeUpdateCollectionModal);
  const deleteCollection = useDeleteCollection(() => {
    navigate(paths.collection("default"));
    closeDeleteCollectionModal();
  });

  return (
    <div className="if-main mk pg">
      <AddCollectionModal
        className="max-w-[500px]"
        title="Add Collection"
        content={
          <div className="space-y-3">
            <p>Enter collection name</p>
            <Input className="w-full" value={input} onChange={(e) => setInput(e.target.value)} />
            <div className="flex justify-center items-center gap-2">
              <Button
                text="Cancel"
                type="button"
                variant="secondary"
                disabled={createCollection.isPending}
                onClick={() => closeAddCollectionModal()}
              />
              <Button
                text="Add"
                type="button"
                disabled={!input || createCollection.isPending}
                onClick={() => createCollection.mutate({ accessToken, name: input.trim() })}
              />
            </div>
          </div>
        }
      />
      <UpdateCollectionModal
        className="max-w-[500px]"
        title="Update Collection"
        content={
          <div className="space-y-3">
            <p>Enter a new collection name</p>
            <Input className="w-full" value={input} onChange={(e) => setInput(e.target.value)} />
            <div className="flex justify-center items-center gap-2">
              <Button
                text="Cancel"
                type="button"
                variant="secondary"
                disabled={updateCollection.isPending}
                onClick={() => closeUpdateCollectionModal()}
              />
              <Button
                text="Update"
                type="button"
                disabled={!input || input.trim() === currentCollection?.name || updateCollection.isPending}
                onClick={() => updateCollection.mutate({ accessToken, name: input.trim(), collectionId: id })}
              />
            </div>
          </div>
        }
      />

      <DeleteCollectionModal
        className="max-w-[500px]"
        title="Delete Collection"
        content={
          <div className="space-y-3">
            <p className="text-center">This action cannot be undone. Continue?</p>
            <div className="flex justify-center items-center gap-2">
              <Button
                text="Cancel"
                type="button"
                variant="secondary"
                disabled={deleteCollection.isPending}
                onClick={() => closeDeleteCollectionModal()}
              />
              <Button
                text="Delete"
                type="button"
                disabled={deleteCollection.isPending}
                onClick={() => deleteCollection.mutate({ accessToken, collectionId: id })}
              />
            </div>
          </div>
        }
      />
      {(!address || isAccessTokenExpired(accessToken)) && (
        <button className="mk-link" type="button" onClick={() => checkWalletConnectAndSignIn()}>
          Sign in to view and manage your market collections
        </button>
      )}

      {isAccountConnectedAndSignedIn && collections.length > 0 && (
        <div className="pg-group">
          {collections.map((collection) => {
            return (
              <button
                className={clsx("ef-chip", id === collection.id && "is-active")}
                key={collection.id}
                onClick={() => navigate(paths.collection(collection.url ?? collection.id))}
                type="button"
              >
                {collection.name}
              </button>
            );
          })}
          <button className="ef-btn ef-btn--ghost ef-btn--pill" onClick={() => openAddCollectionModal()} type="button">
            <EfIcon name="plus" />
            Add a collection
          </button>
        </div>
      )}

      {currentCollection && (
        <div>
          <div className="flex gap-2 items-center">
            <h1 className="pg-h1">
              {currentCollection.name}
              {isTwoStringsEqual(currentCollection.userId, address) ? null : currentCollection.userId ? (
                <>
                  {" ("}
                  <CollectionOwnerName address={currentCollection.userId} />
                  {"'s collection)"}
                </>
              ) : null}
            </h1>
            {id !== "default" &&
              isAccountConnectedAndSignedIn &&
              isTwoStringsEqual(currentCollection.userId, address) && (
                <DropdownWrapper
                  isOpen={isOpen}
                  setIsOpen={setIsOpen}
                  className="w-[200px]"
                  content={
                    <div className="p-2">
                      <button
                        type="button"
                        className="w-full rounded-[8px] p-2 hover:bg-[#ededed] transition-all"
                        onClick={() => {
                          setInput(currentCollection!.name);
                          openUpdateCollectionModal();
                        }}
                      >
                        Edit Collection Name
                      </button>
                      <button
                        type="button"
                        className="w-full rounded-[8px] p-2 hover:bg-[#ededed] transition-all"
                        onClick={() => openDeleteCollectionModal()}
                      >
                        Remove Collection
                      </button>
                    </div>
                  }
                >
                  <div className="fill-purple-primary group tooltip cursor-pointer">
                    <p className="tooltiptext">Edit</p>
                    <div className="group-hover:opacity-80">
                      <EditIcon />
                    </div>
                  </div>
                </DropdownWrapper>
              )}
          </div>
        </div>
      )}
      {isLoading && (
        <div className="mk-grid" aria-hidden>
          {[0, 1, 2].map((n) => (
            <div key={n} className="shimmer-container h-[300px] rounded-card" />
          ))}
        </div>
      )}

      {!isLoading && data.markets.length === 0 && (
        <div className="mk-empty">
          <p className="mk-empty-t">No markets in this collection</p>
          <p>
            Add one with the star on any <a href="/markets">market</a>.
          </p>
        </div>
      )}

      <div className="mk-grid mb-8">
        {data.markets.map((market) => (
          <MarketCard key={market.id} market={market} />
        ))}
      </div>
      <MarketsPagination pageCount={pageCount} handlePageClick={handlePageClick} page={page} />
    </div>
  );
}

export default CollectionsPage;
