"use client";
import s from "@/app/page.module.css";

/**
 * 첫 안내: 위치 허용 뒤 한 번 뜬다. 시연자가 시연 모드와 AI 채팅을 바로 찾게 해 준다
 * (같은 탭에서 새로고침하면 다시 뜨지 않음)
 */
export default function Welcome({ onDemo, onChat, onClose }: { onDemo: () => void; onChat: () => void; onClose: () => void }) {
  return (
    <div className={s.backdrop} onClick={onClose}>
      <div className={`${s.modal} ${s.welcome}`} role="dialog" aria-label="처음 안내" onClick={(e) => e.stopPropagation()}>
        <div className={s.grab} />
        <h2>🚲 갈겨?말겨?에 오신 걸 환영해요</h2>
        <p className={s.welcomeLead}>타슈 타고 대전 한 바퀴! AI가 짜 준 코스를 돌며 가게에 들르면 포인트를 받아요.</p>

        <button className={`${s.welcomeCard} ${s.welcomeDemo}`} onClick={onDemo}>
          <span className={s.welcomeIcon} aria-hidden>🎬</span>
          <span><b>시연자는 여기를 눌러 시연 모드로 확인해 보세요</b>
            <small>현장에 가지 않아도 자전거가 지도를 따라 이동하고, 버튼 한 번으로 도착 인증돼요.</small></span>
        </button>

        <button className={s.welcomeCard} onClick={onChat}>
          <span className={s.welcomeIcon} aria-hidden>💬</span>
          <span><b>AI 채팅을 이용해 보세요</b>
            <small>&ldquo;국수 먹고 커피 마시고 공원 산책하고 싶어요&rdquo;처럼 말하면 AI가 코스를 새로 짜 줘요. 화면 위 <em>AI 채팅</em> 버튼으로 언제든 열 수 있어요.</small></span>
        </button>

        <button className={s.ghostBtn} onClick={onClose}>그냥 둘러볼게요</button>
      </div>
    </div>
  );
}
