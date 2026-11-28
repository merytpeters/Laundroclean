import { PromoCodeDto } from "src/types/laundrocleanServices/promoCode.dto";
import { mapCurrencySymbol } from "src/types/laundrocleanServices/laundroservices";
import Button from "../Button/Button";
import styles from "./PromoCard.module.css";

type PromoCardProps = {
    promos: PromoCodeDto[];
};

const SUPPORTED_CURRENCIES = ["NAIRA", "POUNDS", "DOLLAR"];

export default function PromoCard({ promos }: PromoCardProps) {
    return (
        <>
            {promos.map((promo) => {
                const currency = promo.currency && SUPPORTED_CURRENCIES.includes(promo.currency)
                    ? mapCurrencySymbol(promo.currency)
                    : "";
                const value = promo.type === "PERCENTAGE"
                    ? `${promo.value}%`
                    : `${currency} ${promo.value}`.trim();
                const usesLeft = promo.usageLimit !== undefined
                    ? Math.max(0, promo.usageLimit - (promo.timesUsed ?? 0))
                    : undefined;

                return (
                    <div className={styles.promocontainer} key={promo.id}>
                        <h3>{value} Discount</h3>
                        <span className={styles.promodescription}>
                            {promo.description || "Limited-time laundry offer"}
                        </span>
                        <span className={styles.textnexpiry}>
                            Valid until {new Date(promo.expiresAt).toLocaleDateString()}
                            {usesLeft !== undefined ? ` · ${usesLeft} uses left` : ""}
                        </span>
                        <Button
                            text={promo.code}
                            href="/user/promotions"
                            className={styles.promocodebtn}
                        />
                    </div>
                );
            })}
        </>
    )
}
