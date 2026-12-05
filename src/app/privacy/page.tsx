import InfoPageLayout from "@/components/InfoPageLayout";

export default function PrivacyPage() {
  return (
    <InfoPageLayout title="개인정보 처리 안내" subtitle="베타 동작을 설명하는 안내 초안 · 정식 운영 전 실제 처리 내역 확인이 필요합니다.">
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-950">
        <strong>실제 개인정보를 입력하지 마세요.</strong>
        <p className="mt-1">현재 회원가입·SNS 로그인은 인증 서버와 연결되지 않은 데모입니다. 화면에서 입력한 계정 프로필은 브라우저 저장소에 남을 수 있습니다.</p>
      </div>
      <section><h2 className="font-extrabold text-slate-900">베타 화면에서 처리되는 정보</h2><p>데모 회원 기능은 이름, 이메일, 선택한 회원 유형, 입력한 전화번호나 제휴정보 일부를 이 브라우저의 localStorage에 저장합니다. 비밀번호는 실제 인증에 사용되지 않으며 회원 비밀번호로 저장하지 않습니다. 공유 기기에서는 사용하지 마세요.</p></section>
      <section><h2 className="font-extrabold text-slate-900">저장정보 삭제</h2><p>로그아웃하면 브라우저에 저장한 데모 프로필이 삭제됩니다. 브라우저 설정에서 사이트 데이터와 저장공간을 지울 수도 있습니다.</p></section>
      <section><h2 className="font-extrabold text-slate-900">정식 공개 전 미확정 항목</h2><p>개인정보 처리 책임자, 사업자 정보, 보유기간, 처리 위탁·제3자 제공 여부와 문의처는 실제 배포 설정 및 데이터 흐름을 최종 점검한 뒤 확정·게시해야 합니다. 이 안내는 완성된 법적 개인정보 처리방침을 대신하지 않습니다.</p></section>
    </InfoPageLayout>
  );
}
