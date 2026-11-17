import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Typography,
} from "@mui/material";
import { AccessTime, ChatBubbleOutline, EditNote } from "@mui/icons-material";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import { useAuth } from "../auth/useAuth";
import {
  apiErrorMessage,
  fetchMyInquiries,
  formatDateTime,
  inquiryCategoryLabels,
  type SupportInquiry,
} from "../lib/community";

// FAQ 데이터
const faqList = [
  {
    id: 1,
    question: "룸메이트 신청은 어떻게 하나요?",
    answer:
      "방 상세 페이지에서 '룸메이트에게 연락하기'를 눌러 자기소개와 희망 입주 시기를 보내면 됩니다. 호스트가 수락·거절하면 프로필 > 신청 내역에서 결과를 확인할 수 있어요.",
  },
  {
    id: 2,
    question: "입주 전에 호스트에게 질문하고 싶어요.",
    answer:
      "방 상세 페이지의 '문의하기'를 누르면 호스트와 1:1 대화방이 열립니다. 상단 메시지 아이콘에서 답장을 확인하세요.",
  },
  {
    id: 3,
    question: "후기는 누가 남길 수 있나요?",
    answer: "입주 신청이 수락된 사용자만 해당 방에 후기를 남길 수 있어 신뢰할 수 있는 후기만 보여드립니다.",
  },
  {
    id: 4,
    question: "방을 등록하려면 어떻게 하나요?",
    answer: "호스트로 가입한 뒤 상단의 '룸 등록' 메뉴에서 사진, 가격, 생활 규칙을 입력해 등록할 수 있습니다.",
  },
  {
    id: 5,
    question: "비밀번호를 잊어버렸어요.",
    answer:
      "로그인 화면의 '비밀번호 찾기'에서 재설정을 요청하면 운영진이 본인 확인 후 가입 이메일로 안내드립니다. 로그인한 상태라면 프로필 > 보안 설정에서 바로 변경할 수 있어요.",
  },
  {
    id: 6,
    question: "부적절한 사용자나 매물을 신고하고 싶어요.",
    answer: "문의하기에서 문의 유형을 '신고'로 선택해 내용을 남겨 주세요. 운영진이 확인 후 이용 제한 등 조치합니다.",
  },
];

const ContactBoard: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [inquiries, setInquiries] = useState<SupportInquiry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SupportInquiry | null>(null);

  useEffect(() => {
    if (!user) {
      setInquiries([]);
      return;
    }
    setLoading(true);
    fetchMyInquiries()
      .then((data) => {
        setInquiries(data);
        setError(null);
      })
      .catch((err) => setError(apiErrorMessage(err, "문의 내역을 불러오지 못했습니다.")))
      .finally(() => setLoading(false));
  }, [user]);

  // /faq 로 들어오면 FAQ 위치로 스크롤
  useEffect(() => {
    if (location.hash === "#faq" || location.pathname.toLowerCase() === "/faq") {
      window.setTimeout(() => document.getElementById("faq")?.scrollIntoView({ behavior: "smooth" }), 100);
    }
  }, [location]);

  const contactCards = [
    {
      icon: <EditNote sx={{ fontSize: 50, color: "#0d47a1" }} />,
      title: "온라인 문의",
      content: (
        <>
          24시간 접수 가능 <br />
          회원은 내 문의 내역에서 답변 확인 <br />
          <Chip label="문의하기 버튼 이용" color="primary" size="small" sx={{ mt: 1 }} />
        </>
      ),
      color: "#e3f2fd",
    },
    {
      icon: <ChatBubbleOutline sx={{ fontSize: 50, color: "#0d47a1" }} />,
      title: "호스트 문의",
      content: (
        <>
          방에 관한 질문은 <br />
          방 상세 페이지의 &lsquo;문의하기&rsquo;로 <br />
          <Chip label="1:1 메시지" color="secondary" size="small" sx={{ mt: 1 }} />
        </>
      ),
      color: "#f3e5f5",
    },
    {
      icon: <AccessTime sx={{ fontSize: 50, color: "#0d47a1" }} />,
      title: "응답 시간",
      content: (
        <>
          일반 문의: 영업일 기준 1~2일 <br />
          신고 문의: 우선 처리 <br />
          <Chip label="평일 09:00~18:00 처리" color="success" size="small" sx={{ mt: 1 }} />
        </>
      ),
      color: "#fff3e0",
    },
  ];

  return (
    <Box>
      <SiteHeader />
      {/* 헤더 */}
      <Box
        sx={{
          width: "100%",
          backgroundColor: "#0d47a1",
          color: "white",
          py: { xs: 8, md: 13 },
          px: 2,
          textAlign: "center",
        }}
      >
        <Typography sx={{ fontSize: { xs: 30, md: 42 } }} variant="h4" fontWeight="bold" gutterBottom>
          무엇을 도와드릴까요?
        </Typography>
        <Typography sx={{ opacity: 0.9, mt: 1, fontSize: { xs: 17, md: 22 } }}>
          ShareStay+ 이용 중 궁금한 점이 있으시면 언제든지 연락해주세요.
        </Typography>
      </Box>

      {/* 카드 섹션 */}
      <Box sx={{ maxWidth: 1100, mx: "auto", mt: 6, px: 2 }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", gap: 4, flexWrap: "wrap" }}>
          {contactCards.map((card, idx) => (
            <Card
              key={idx}
              sx={{
                flex: "1 1 30%",
                minWidth: 260,
                textAlign: "center",
                py: 4,
                borderRadius: 3,
                boxShadow: "0 6px 20px rgba(0,0,0,0.08)",
                transition: "0.3s",
                backgroundColor: card.color,
                "&:hover": {
                  transform: "translateY(-6px)",
                  boxShadow: "0 12px 25px rgba(0,0,0,0.15)",
                },
              }}
            >
              <CardContent>
                {card.icon}
                <Typography variant="h6" fontWeight="bold" my={1.5}>
                  {card.title}
                </Typography>
                <Typography component="div" sx={{ color: "#555", fontSize: 16, lineHeight: 1.6 }}>
                  {card.content}
                </Typography>
              </CardContent>
            </Card>
          ))}
        </Box>
      </Box>

      {/* 내 문의 내역 */}
      <Box sx={{ maxWidth: 800, mx: "auto", mt: 10, px: 2 }}>
        <Typography variant="h5" fontWeight={600} sx={{ mb: 2 }}>
          📌 내 문의 내역
        </Typography>
        <Card sx={{ boxShadow: "0 4px 12px rgba(0,0,0,0.06)" }}>
          {!user ? (
            <CardContent>
              <Typography color="text.secondary" sx={{ mb: 2 }}>
                로그인하면 내가 남긴 문의와 답변을 확인할 수 있어요. 비회원 문의는 입력한 이메일로 답변드립니다.
              </Typography>
              <Button variant="outlined" onClick={() => navigate("/login")}>
                로그인
              </Button>
            </CardContent>
          ) : loading ? (
            <Box sx={{ py: 4, textAlign: "center" }}>
              <CircularProgress size={28} />
            </Box>
          ) : error ? (
            <Alert severity="error">{error}</Alert>
          ) : inquiries.length === 0 ? (
            <CardContent>
              <Typography color="text.secondary">아직 남긴 문의가 없습니다.</Typography>
            </CardContent>
          ) : (
            <List disablePadding>
              {inquiries.map((item, index) => (
                <React.Fragment key={item.id}>
                  <ListItem disablePadding>
                    <ListItemButton onClick={() => setSelected(item)}>
                      <ListItemText
                        primary={item.title}
                        secondary={`${inquiryCategoryLabels[item.category] ?? item.category} · ${formatDateTime(item.createdAt)}`}
                        primaryTypographyProps={{ fontSize: 16, fontWeight: 500 }}
                      />
                      <Chip
                        size="small"
                        label={item.status === "ANSWERED" ? "답변 완료" : "답변 대기"}
                        color={item.status === "ANSWERED" ? "success" : "default"}
                      />
                    </ListItemButton>
                  </ListItem>
                  {index < inquiries.length - 1 && <Divider />}
                </React.Fragment>
              ))}
            </List>
          )}
        </Card>
      </Box>

      {/* FAQ */}
      <Box id="faq" sx={{ maxWidth: 800, mx: "auto", mt: 8, px: 2, scrollMarginTop: 96 }}>
        <Typography variant="h5" fontWeight={600} sx={{ mb: 2 }}>
          ❓ 자주 묻는 질문
        </Typography>
        <Card sx={{ boxShadow: "0 4px 12px rgba(0,0,0,0.06)" }}>
          {faqList.map((item, index) => (
            <Box
              key={item.id}
              sx={{
                px: 3,
                py: 2,
                borderBottom: index < faqList.length - 1 ? "1px solid #eee" : "none",
                backgroundColor: index % 2 === 0 ? "#fafafa" : "#fff",
              }}
            >
              <Typography fontWeight="bold" sx={{ mb: 1 }}>
                Q. {item.question}
              </Typography>
              <Typography sx={{ color: "#555" }}>A. {item.answer}</Typography>
            </Box>
          ))}
        </Card>
      </Box>

      {/* 문의하기 버튼 */}
      <Box sx={{ textAlign: "center", mt: 6, mb: 10 }}>
        <Button variant="contained" size="large" color="primary" onClick={() => navigate("/contact/inquiry")}>
          문의하기
        </Button>
      </Box>

      <Dialog open={Boolean(selected)} onClose={() => setSelected(null)} fullWidth maxWidth="sm">
        <DialogTitle fontWeight={800}>{selected?.title}</DialogTitle>
        <DialogContent dividers>
          <Typography variant="caption" color="text.secondary">
            {selected && (inquiryCategoryLabels[selected.category] ?? selected.category)} ·{" "}
            {formatDateTime(selected?.createdAt)}
          </Typography>
          <Typography whiteSpace="pre-line" sx={{ mt: 1.5 }}>
            {selected?.content}
          </Typography>
          <Divider sx={{ my: 2 }} />
          {selected?.answer ? (
            <Box sx={{ p: 2, borderRadius: 2, bgcolor: "#f1f8e9" }}>
              <Typography fontWeight={700} sx={{ mb: 0.5 }}>
                운영진 답변
              </Typography>
              <Typography whiteSpace="pre-line">{selected.answer}</Typography>
              <Typography variant="caption" color="text.secondary">
                {formatDateTime(selected.answeredAt)}
              </Typography>
            </Box>
          ) : (
            <Typography color="text.secondary">아직 답변이 등록되지 않았습니다. 조금만 기다려 주세요.</Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelected(null)}>닫기</Button>
        </DialogActions>
      </Dialog>

      <SiteFooter />
    </Box>
  );
};

export default ContactBoard;
