import { NextRequest, NextResponse } from "next/server";
import { accountFromRequest } from "@/lib/accountStore";
import { MEMBER_COOKIE, memberIdFromToken, getMember, memberStoreConfigured, publicMember } from "@/lib/memberStore";
import { confirmTossPayment, getTossPaymentByOrderId, memberIdFromOrderId, publicOrder, settleOrder, tossTakesRealMoney, TossError } from "@/lib/tossPayments";

// 결제창 성공 후 돌아온 paymentKey·orderId·amount로 토스에 결제 승인을 요청하고 회원 기간에 반영한다.
// 금액은 브라우저 값이 아니라 회원 기록에 저장해 둔 주문 금액과 맞춰 본다.
export async function POST(request: NextRequest) {
  if (!tossTakesRealMoney() || !memberStoreConfigured()) return NextResponse.json({ error: "지금은 새 유료 멤버십 결제를 받지 않고 있어요." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const paymentKey = typeof body.paymentKey === "string" ? body.paymentKey.slice(0, 200) : "";
  const orderId = typeof body.orderId === "string" ? body.orderId : "";
  const amount = Number(body.amount);
  const memberId = memberIdFromOrderId(orderId);
  if (!paymentKey || !memberId || !Number.isFinite(amount)) return NextResponse.json({ error: "결제 정보가 올바르지 않습니다." }, { status: 400 });

  const record = await getMember(memberId).catch(() => null);
  const sessionId=await memberIdFromToken(request.cookies.get(MEMBER_COOKIE)?.value).catch(()=>null);
  if(sessionId!==memberId){
    const account=await accountFromRequest(request).catch(()=>null);
    if(!account||!record?.account_id||record.account_id!==account.id)
      return NextResponse.json({error:"결제를 신청한 계정으로 다시 로그인해 주세요."},{status:403});
  }
  const order = record?.pending_order;
  if (!record || !order || order.order_id !== orderId) return NextResponse.json({ error: "주문 정보를 찾지 못했습니다." }, { status: 404 });
  if(order.refunded_amount===order.amount)return NextResponse.json({error:"이미 환불된 주문입니다."},{status:409});
  if (order.amount !== amount) return NextResponse.json({ error: "결제 금액이 주문 금액과 다릅니다." }, { status: 400 });

  try {
    if (order.status !== "paid") {
      let payment;
      try {
        payment = await confirmTossPayment(paymentKey, orderId, amount);
      } catch (error) {
        // 새로고침 등으로 이미 승인된 결제면 조회로 이어서 처리한다
        if (error instanceof TossError && error.code === "ALREADY_PROCESSED_PAYMENT") payment = await getTossPaymentByOrderId(orderId);
        else throw error;
      }
      await settleOrder(record, payment);
    }
    return NextResponse.json({ order: publicOrder(record.pending_order), member: publicMember(record) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "결제를 승인하지 못했습니다.";
    return NextResponse.json({ error: message, code: error instanceof TossError ? error.code : undefined }, { status: error instanceof TossError && error.status < 500 ? 400 : 502 });
  }
}
