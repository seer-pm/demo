import Button from "@/components/Form/Button";
import { useArbitrationRequest } from "@/hooks/useArbitrationRequest";
import { useModal } from "@/hooks/useModal";
import { mainnet } from "@/lib/chains";
import { formatDate, getTimeLeft } from "@/lib/date";
import { CalendarIcon } from "@/lib/icons";
import { paths } from "@/lib/paths";
import {
  ANSWERED_TOO_SOON,
  Market,
  MarketStatus,
  MarketTypes,
  Question,
  getAnswerTextFromMarket,
  getMarketType,
  getQuestionStatus,
  getRealityLink,
  isFinalized,
} from "@seer-pm/sdk";
import clsx from "clsx";
import { type CSSProperties, useState } from "react";
import { AnswerForm } from "../AnswerForm";
import { RaiseDisputeForm } from "../RaiseDisputeForm";
import { ExecuteActions, QuestionLine } from "./QuestionLine";
import { COLORS } from "./index.ts";

interface MarketInfoProps {
  market: Market;
  marketStatus: MarketStatus;
  isPreview: boolean;
  openAnswerModal: (question: Question) => void;
}

function getOpeningTime(market: Market) {
  return `${formatDate(market.questions[0].opening_ts)} UTC`;
}

function MarketQuestionsStatus({ market, marketStatus, isPreview, openAnswerModal }: MarketInfoProps) {
  const {
    Modal: QuestionsModal,
    openModal: openQuestionsModal,
    closeModal: closeQuestionsModal,
  } = useModal("questions-modal");

  if (marketStatus === MarketStatus.NOT_OPEN) {
    return (
      <div className={clsx("flex items-center space-x-2", COLORS[marketStatus]?.text)}>
        <CalendarIcon />

        {market.questions.length === 1 ? (
          <div>
            <a href={getRealityLink(market.chainId, market.questions[0].id)} target="_blank" rel="noreferrer">
              Resolution opening at {getOpeningTime(market)}
            </a>
          </div>
        ) : (
          <>
            <QuestionsModal
              title="Reality questions"
              content={
                <div>
                  <div className="space-y-[5px]">
                    {market.questions.map((question, i) => (
                      <div key={question.id}>
                        <a
                          href={getRealityLink(market.chainId, question.id)}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:underline"
                        >
                          {market.outcomes[i]}
                        </a>
                      </div>
                    ))}
                  </div>
                  <div className="text-center mt-[24px]">
                    <Button type="button" variant="secondary" text="Return" onClick={closeQuestionsModal} />
                  </div>
                </div>
              }
            />
            <button type="button" onClick={openQuestionsModal} className="text-left">
              Resolution opening at {getOpeningTime(market)}
            </button>
          </>
        )}
      </div>
    );
  }

  const marketType = getMarketType(market);

  return (
    <div className="space-y-[16px]">
      {market.questions.map((question, i) => (
        <QuestionLine
          key={question.id}
          {...{ question, questionIndex: i, openAnswerModal, market, marketType, marketStatus, isPreview }}
        />
      ))}
    </div>
  );
}

function KlerosCase({ question, chainId }: { question: Question; chainId: Market["chainId"] }) {
  const { data: arbitrationRequest } = useArbitrationRequest(question.id, chainId);
  const disputeId = arbitrationRequest?.disputeId || 0n;
  if (!disputeId) return null;
  return (
    <a className="mk-link" href={paths.klerosDispute(disputeId, mainnet.id)} target="_blank" rel="noreferrer">
      Kleros case ↗
    </a>
  );
}

/** What a question waits for, and the action that moves it on */
function QuestionNext({
  market,
  marketStatus,
  question,
  questionIndex,
  openAnswerModal,
}: {
  market: Market;
  marketStatus: MarketStatus;
  question: Question;
  questionIndex: number;
  openAnswerModal: (question: Question) => void;
}) {
  const status = getQuestionStatus(question);
  const reality = (
    <a className="mk-link" href={getRealityLink(market.chainId, question.id)} target="_blank" rel="noreferrer">
      Reality.eth ↗
    </a>
  );
  const answer = (text: string) => (
    <button type="button" className="mk-link" onClick={() => openAnswerModal(question)}>
      {text}
    </button>
  );
  if (status === MarketStatus.NOT_OPEN) {
    return (
      <>
        <span className="muted">Opens {formatDate(question.opening_ts, "d MMM yyyy, HH:mm")} UTC on</span> {reality}
      </>
    );
  }
  if (status === MarketStatus.OPEN || (status === MarketStatus.ANSWER_NOT_FINAL && question.finalize_ts === 0)) {
    return answer("Answer on Reality.eth");
  }
  if (status === MarketStatus.ANSWER_NOT_FINAL) {
    if (isFinalized(question)) return <span className="muted">Final</span>;
    return (
      <>
        <span className="muted">Correctable for {getTimeLeft(question.finalize_ts)} on</span> {answer("Reality.eth")}
      </>
    );
  }
  if (status === MarketStatus.IN_DISPUTE) {
    return (
      <span className="mk-rnext">
        <span className="muted">In dispute</span>
        <KlerosCase question={question} chainId={market.chainId} />
        {reality}
      </span>
    );
  }
  if (marketStatus === MarketStatus.PENDING_EXECUTION) {
    const isMultiScalar = getMarketType(market) === MarketTypes.MULTI_SCALAR;
    return (
      <ExecuteActions
        question={question}
        questionIndex={questionIndex}
        market={market}
        isMultiScalar={isMultiScalar}
        isMultiScalarReadyToExecute={
          isMultiScalar && market.questions.every((q) => q.best_answer !== ANSWERED_TOO_SOON)
        }
        buttonClass="mk-link"
      />
    );
  }
  return reality;
}

/** The answer card's resolution: one row per Reality.eth question, its answer and what it waits for */
function ResolutionTable({
  market,
  marketStatus,
  openAnswerModal,
}: {
  market: Market;
  marketStatus: MarketStatus;
  openAnswerModal: (question: Question) => void;
}) {
  const perOutcome = market.questions.length > 1;
  return (
    <div className="ef-table-wrap" data-max-h style={{ "--max-h": "320px" } as CSSProperties}>
      <table className="ef-table ef-table--dense mk-dtable">
        <caption className="ef-sr-only">Answer to each Reality.eth question</caption>
        <thead>
          <tr>
            {perOutcome && <th scope="col">Outcome</th>}
            <th scope="col">Answer</th>
            <th scope="col">Next</th>
          </tr>
        </thead>
        <tbody>
          {market.questions.map((question, i) => (
            <tr key={question.id}>
              {perOutcome && <th scope="row">{market.outcomes[i]}</th>}
              <td className={clsx(question.finalize_ts === 0 && "muted")}>
                {getAnswerTextFromMarket(question, market, "No answer yet")}
              </td>
              <td>
                <QuestionNext
                  market={market}
                  marketStatus={marketStatus}
                  question={question}
                  questionIndex={i}
                  openAnswerModal={openAnswerModal}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A market's resolution and its answer and dispute forms. "table" is the answer card's; "lines" the old card's */
export function MarketInfo({
  market,
  marketStatus,
  isPreview,
  variant = "lines",
}: {
  market: Market;
  marketStatus?: MarketStatus;
  isPreview: boolean;
  variant?: "lines" | "table";
}) {
  const { Modal: AnswerModal, openModal: openAnswerModal, closeModal: closeAnswerModal } = useModal("answer-modal");
  const {
    Modal: RaiseDisputeModal,
    openModal: openRaiseDisputeModal,
    closeModal: closeRaiseDisputeModal,
  } = useModal("raise-dispute-modal");
  const [modalQuestion, setModalQuestion] = useState<Question | undefined>();

  const showAnswerModal = (question: Question) => {
    setModalQuestion(question);
    openAnswerModal();
  };

  if (!market || !marketStatus) {
    return null;
  }

  return (
    <div className={clsx(variant === "lines" && (isPreview ? "text-[12px]" : "text-[14px]"))}>
      {variant === "table" ? (
        <ResolutionTable market={market} marketStatus={marketStatus} openAnswerModal={showAnswerModal} />
      ) : (
        <MarketQuestionsStatus
          market={market}
          marketStatus={marketStatus}
          isPreview={isPreview}
          openAnswerModal={showAnswerModal}
        />
      )}
      {modalQuestion && (
        <RaiseDisputeModal
          title="Raise a Dispute"
          content={
            <RaiseDisputeForm question={modalQuestion} closeModal={closeRaiseDisputeModal} chainId={market.chainId} />
          }
        />
      )}
      {modalQuestion && (
        <AnswerModal
          title="Report Answer"
          content={
            <AnswerForm
              market={market}
              marketStatus={marketStatus}
              question={modalQuestion}
              closeModal={closeAnswerModal}
              raiseDispute={() => {
                closeAnswerModal();
                openRaiseDisputeModal();
              }}
            />
          }
        />
      )}
    </div>
  );
}
