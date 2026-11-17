// src/pages/Contact.tsx
// 고객센터 문의 작성 (비회원도 가능, 회원은 이름/이메일 자동 입력)
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Link as RouterLink, useNavigate, useSearchParams } from "react-router-dom";
import "./contact.css";
import SiteHeader from "../components/SiteHeader";
import { useAuth } from "../auth/useAuth";
import {
  apiErrorMessage,
  createInquiry,
  inquiryCategoryLabels,
  type InquiryCategory,
} from "../lib/community";

const categories = Object.keys(inquiryCategoryLabels) as InquiryCategory[];

export default function Contact() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialCategory = (searchParams.get("category") ?? "GENERAL").toUpperCase() as InquiryCategory;

  const [form, setForm] = useState({
    name: "",
    email: "",
    category: categories.includes(initialCategory) ? initialCategory : "GENERAL",
    title: "",
    message: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneId, setDoneId] = useState<number | null>(null);

  useEffect(() => {
    if (user) {
      setForm((prev) => ({
        ...prev,
        name: prev.name || user.nickname || "",
        email: prev.email || user.username || "",
      }));
    }
  }, [user]);

  const handleChange = (
    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const created = await createInquiry({
        name: form.name.trim(),
        email: form.email.trim(),
        category: form.category as InquiryCategory,
        title: form.title.trim(),
        content: form.message.trim(),
      });
      setDoneId(created.id);
      setForm((prev) => ({ ...prev, title: "", message: "" }));
    } catch (err) {
      setError(apiErrorMessage(err, "문의를 접수하지 못했습니다. 잠시 후 다시 시도해 주세요."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <SiteHeader />
      <div className="contact-wrapper">
        <div className="contact-container">
          <h1 className="contact-title">문의하기</h1>
          <p className="contact-desc">
            궁금한 내용이나 문의사항을 남겨주시면 운영진이 확인 후 답변드릴게요😊
          </p>

          {doneId ? (
            <div className="contact-done">
              <p>
                <strong>문의가 접수되었습니다. (접수번호 #{doneId})</strong>
              </p>
              <p>
                {user
                  ? "답변이 등록되면 고객센터의 '내 문의 내역'에서 확인할 수 있어요."
                  : `답변은 입력하신 이메일(${form.email})로 안내드릴게요.`}
              </p>
              <div className="contact-done-actions">
                <button type="button" className="submit-btn" onClick={() => navigate("/contact")}>
                  고객센터로 돌아가기
                </button>
                <button type="button" className="secondary-btn" onClick={() => setDoneId(null)}>
                  추가 문의하기
                </button>
              </div>
            </div>
          ) : (
            <form className="contact-form" onSubmit={handleSubmit}>
              <div className="form-group">
                <label>
                  문의 유형 <span style={{ color: "red" }}>*</span>
                </label>
                <select name="category" value={form.category} onChange={handleChange}>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {inquiryCategoryLabels[c]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label>
                  이름 <span style={{ color: "red" }}>*</span>
                </label>
                <input
                  type="text"
                  name="name"
                  value={form.name}
                  onChange={handleChange}
                  placeholder="이름을 입력하세요"
                  maxLength={50}
                  required
                />
              </div>

              <div className="form-group">
                <label>
                  이메일 <span style={{ color: "red" }}>*</span>
                </label>
                <input
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={handleChange}
                  placeholder="답변 받을 이메일을 입력하세요"
                  maxLength={120}
                  required
                />
              </div>

              <div className="form-group">
                <label>
                  제목 <span style={{ color: "red" }}>*</span>
                </label>
                <input
                  type="text"
                  name="title"
                  value={form.title}
                  onChange={handleChange}
                  placeholder="문의 제목을 입력하세요"
                  maxLength={120}
                  required
                />
              </div>

              <div className="form-group">
                <label>
                  문의 내용 <span style={{ color: "red" }}>*</span>
                </label>
                <textarea
                  name="message"
                  value={form.message}
                  onChange={handleChange}
                  placeholder="문의 내용을 입력하세요"
                  maxLength={3000}
                  required
                />
              </div>

              {error && <p className="contact-error">{error}</p>}

              <button type="submit" className="submit-btn" disabled={submitting}>
                {submitting ? "접수 중..." : "문의 보내기"}
              </button>
              <RouterLink to="/contact" className="contact-back">
                고객센터로 돌아가기
              </RouterLink>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
