import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-4xl font-extrabold text-teal-700">404</p>
      <h1 className="text-lg font-extrabold text-slate-900">
        페이지를 찾을 수 없습니다
      </h1>
      <p className="text-sm text-slate-600">
        주소가 잘못되었거나 삭제된 페이지예요.
      </p>
      <Link
        href="/"
        className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white hover:bg-teal-800 active:bg-teal-900"
      >
        홈으로 돌아가기
      </Link>
    </main>
  );
}
