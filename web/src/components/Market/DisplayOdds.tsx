import { QuestionIcon } from "@/lib/icons";
import { isOdd } from "@seer-pm/sdk";
import Tooltip from "../Tooltip";

/** An outcome's price in cents of its collateral. Prices are not rescaled, so they are not shares of 100%. */
export function DisplayOdds({ odd }: { odd: number | undefined | null }) {
  if (!isOdd(odd)) {
    return (
      <div className="flex space-x-2 items-center">
        <div>NA</div>
        <Tooltip
          trigger={<QuestionIcon fill="#9747FF" />}
          content={
            <div>
              The price cannot be displayed because it is missing or far above 1. This typically happens when there is
              insufficient liquidity in the market.
            </div>
          }
        />
      </div>
    );
  }

  return `${odd}¢`;
}
