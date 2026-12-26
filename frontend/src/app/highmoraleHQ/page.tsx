import type { Metadata } from "next";
import Image from "next/image";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: "Duty Officer Sign In",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <div className="hq">
      <div className="hq-photo">
        <div className="hq-photo-cut">
          <Image
            src="/images/hq-group.webp?v=2"
            alt="Seven service members kneeling in front of a Zambia Air Force aircraft"
            fill
            priority
            unoptimized
          />
          <div className="hq-words">
            <p>To Strive for Excellence</p>
            <p>For a safe and prosperous Zambia</p>
          </div>
        </div>
      </div>
      <main className="hq-panel">
        <div className="hq-form">
          <header>
            <Image src="/images/tts-crest.webp" alt="Technical Training School crest: To Strive for Excellence" width={400} height={403} unoptimized priority />
            <h1>Technical Training School</h1>
            <p>Trainee bed check</p>
          </header>
          <LoginForm />
        </div>
      </main>
    </div>
  );
}
