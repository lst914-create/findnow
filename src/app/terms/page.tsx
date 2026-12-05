import InfoPageLayout from "@/components/InfoPageLayout";

export default function TermsPage() {
  return (
    <InfoPageLayout title="서비스 이용 안내" subtitle="베타 서비스 안내 · 정식 운영 약관은 운영 정보 확정 후 게시해야 합니다.">
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
        <strong>현재 베타 운영 중입니다.</strong>
        <p className="mt-1">서비스의 일부 화면과 회원 기능은 시연용입니다. 유료 요금은 출시 예정 가격이며 실제 결제·자동 갱신·유료 혜택이 제공되지 않습니다.</p>
      </div>
      <section><h2 className="font-extrabold text-slate-900">정보 이용</h2><p>실거래·청약·정비사업 정보는 원천 기관의 공개자료를 가공해 제공합니다. 공개 지연, 정정·해제, 매칭 오류와 적재 누락이 있을 수 있으며 모든 지역·기간의 완전성을 보증하지 않습니다.</p></section>
      <section><h2 className="font-extrabold text-slate-900">투자 판단</h2><p>가격 요약과 계산·추정값은 참고 정보이며 매물의 실제 상태나 수익을 보장하지 않습니다. 계약·대출·투자 전 원자료와 관계 기관, 자격 있는 전문가를 통해 확인해 주세요.</p></section>
      <section><h2 className="font-extrabold text-slate-900">계정 및 유료 기능</h2><p>현재 로그인 화면은 실제 이메일·카카오·네이버·Google 인증을 수행하지 않고 브라우저에 데모 프로필을 저장합니다. 유료 구독과 리포트 결제는 연동되지 않았습니다. 실제 비밀번호, 금융정보, 사업자등록번호 등 민감 정보를 입력하지 마세요.</p></section>
      <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">정식 약관 게시 전 서비스 운영자, 사업자·통신판매 정보, 문의처와 실제 결제·환불 절차를 확인해야 합니다.</p>
    </InfoPageLayout>
  );
}
