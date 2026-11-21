﻿// src/pages/EditRoom.tsx
import { lookupAddress, nearestStation, preferFullAddress, regionFromCoords } from "../lib/geo";
import RoomExtraFields, { extraPayload } from "../components/RoomExtraFields";
import {
  Alert,
  Box,
  Button,
  Container,
  InputAdornment,
  FormControlLabel,
  Checkbox,
  MenuItem,
  Paper,
  Stack,
  Typography,
  CircularProgress,
} from "@mui/material";
import Grid from "@mui/material/Unstable_Grid2";
import { HomeWork, LocationOn } from "@mui/icons-material";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate, useParams } from "react-router-dom";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import RoomImagePicker from "../components/RoomImagePicker";
import FormTextField from "../components/FormTextField";
import { api } from "../lib/api";
import { useAuth } from "../auth/useAuth";
import type {
  RoomDetailApiResponse,
  RoomAvailabilityStatus,
  RoomRequestPayload,
} from "../types/room";
import { apiErrorMessage } from "../lib/community";

/** "1,000,000원", " 50 만" 같은 입력에서 숫자만 남긴다 */
const toAmount = (value: string | undefined) => Number(String(value ?? "").replace(/[,\s원₩]/g, ""));
const MAX_AMOUNT = 2_000_000_000;



const roomSchema = z.object({
  title: z.string().min(1, "제목을 입력해주세요."),
  rentPrice: z
    .string()
    .min(1, "월세를 입력해주세요.")
    .refine((value) => !Number.isNaN(toAmount(value)), "월세는 숫자로 입력해주세요.")
    .refine((value) => toAmount(value) <= MAX_AMOUNT, "월세가 너무 큽니다."),
    deposit: z
    .string()
    .min(1, "보증금을 입력해주세요. 없으면 0")
    .refine((value) => !Number.isNaN(toAmount(value)), "보증금은 숫자로 입력해주세요.")
    .refine((value) => toAmount(value) <= MAX_AMOUNT, "보증금은 20억 원 이하로 입력해주세요."),
  type: z.string().min(1, "방 유형을 선택해주세요."),
  availabilityStatus: z
    .string()
    .min(1, "입주 가능 상태를 선택해주세요."),
  address: z.string().min(1, "주소를 입력해주세요."),
  latitude: z
    .string()
    .optional()
    .refine(
      (value) => !value || !Number.isNaN(Number(value)),
      "위도는 숫자로 입력해주세요."
    ),
  longitude: z
    .string()
    .optional()
    .refine(
      (value) => !value || !Number.isNaN(Number(value)),
      "경도는 숫자로 입력해주세요."
    ),
  preferredGender: z.string().optional(),
  preferredAge: z.string().optional(),
  totalMembers: z.string().optional(),
  description: z
    .string()
    .min(10, "상세 설명을 10자 이상 작성해주세요.")
    .max(1000, "상세 설명은 1000자 이하로 작성해주세요."),
  maintenanceMode: z.string().optional(),
  maintenanceFee: z
    .string()
    .optional()
    .refine((v) => !v || !Number.isNaN(Number(v.replace(/[,\s원₩]/g, ""))), "관리비는 숫자로 입력해주세요."),
  minStayMonths: z.string().optional(),
  houseRules: z
    .string()
    .max(2000, "생활 규칙은 2000자 이하로 작성해주세요.")
    .optional(),
  videoUrl: z
    .string()
    .trim()
    .max(300, "링크가 너무 길어요.")
    .refine(
      (v) => !v || /^https:\/\/(www\.|m\.)?(youtube\.com\/(watch\?v=|shorts\/|embed\/)|youtu\.be\/|vimeo\.com\/)/.test(v),
      "YouTube 또는 Vimeo 링크만 넣을 수 있어요."
    )
    .optional(),
});

type FormValues = z.infer<typeof roomSchema>;

const roomTypes = [
  { value: "원룸", label: "원룸" },
  { value: "투룸", label: "투룸" },
  { value: "오피스텔", label: "오피스텔" },
  { value: "아파트", label: "아파트" },
  { value: "쉐어하우스", label: "쉐어하우스" },
];

const availabilityOptions = [
  { value: "AVAILABLE", label: "모집중" },
  { value: "PENDING", label: "예약중" },
  { value: "UNAVAILABLE", label: "마감" },
];

const availabilityStatusMap: Record<RoomAvailabilityStatus, number> = {
  AVAILABLE: 0,
  PENDING: 1,
  UNAVAILABLE: 2,
};

const reverseAvailabilityStatusMap: Record<number, RoomAvailabilityStatus> = {
  0: "AVAILABLE",
  1: "PENDING",
  2: "UNAVAILABLE",
};

const preferredGenderOptions = [
  { value: "", label: "선택 안 함" },
  { value: "남성 선호", label: "남성 선호" },
  { value: "여성 선호", label: "여성 선호" },
  { value: "성별 무관", label: "성별 무관" },
];

const preferredAgeOptions = [
  { value: "", label: "선택 안 함" },
  { value: "20대", label: "20대" },
  { value: "30대", label: "30대" },
  { value: "40대", label: "40대" },
  { value: "50대", label: "50대 이상" },
];

const totalMemberOptions = [
  { value: "", label: "선택 안 함" },
  { value: "1", label: "1명" },
  { value: "2", label: "2명" },
  { value: "3", label: "3명" },
  { value: "4", label: "4명 이상" },
];

const lifestyleOptions = [
  "금연",
  "흡연",
  "조용한 생활",
  "사교적",
  "청소 자주",
  "요리 자주",
  "늦게 귀가",
  "일찍 기상",
  "운동 좋아함",
  "음악 감상",
  "게임",
  "독서",
];

const facilityOptions = [
  "에어컨",
  "냉장고",
  "세탁기",
  "인터넷",
  "와이파이",
  "엘리베이터",
  "TV",
  "침대",
  "책상",
  "보안시설",
  "주차장",
  "헬스장",
  "베란다",
  "반려동물 가능",
];

export default function EditRoom() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const roleList = user?.roles ?? (user?.role ? [user.role] : []);
  const isAdmin = roleList.includes("ADMIN");

  const [roomHostId, setRoomHostId] = useState<number | null>(null);
  const [ownerUserId, setOwnerUserId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [images, setImages] = useState<File[]>([]);
  const [selectedLifestyle, setSelectedLifestyle] = useState<string[]>([]);
  const [selectedFacilities, setSelectedFacilities] = useState<string[]>([]);
  const [existingImages, setExistingImages] = useState<string[]>([]);
  const initialImagesRef = useRef<string[]>([]);
  // 처음 불러온 주소·좌표: 주소만 바꾸면 좌표도 새 주소로 옮기기 위해 기억해 둔다
  const initialLocationRef = useRef<{ address: string; latitude: string; longitude: string }>({ address: "", latitude: "", longitude: "" });
  const lastValuesRef = useRef<FormValues | null>(null);
  const initialLifestyleRef = useRef<string[]>([]);
  const initialFacilitiesRef = useRef<string[]>([]);

  const {
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(roomSchema),
    defaultValues: {
      title: "",
      rentPrice: "",
      deposit: "",
      type: "원룸",
      availabilityStatus: "AVAILABLE",
      address: "",
      latitude: "",
      longitude: "",
      preferredGender: "",
      preferredAge: "",
      totalMembers: "",
      description: "",
      maintenanceMode: "",
      maintenanceFee: "",
      minStayMonths: "",
      houseRules: "",
      videoUrl: "",
    },
  });

  const canManageRoom = useMemo(() => {
    if (!user) return false;
    if (isAdmin) return true;
    return ownerUserId != null && ownerUserId === user.id;
  }, [isAdmin, ownerUserId, user]);

  const toggleSelection = (
    value: string,
    setter: (updater: (prev: string[]) => string[]) => void
  ) =>
    setter((prev) =>
      prev.includes(value)
        ? prev.filter((item) => item !== value)
        : [...prev, value]
    );

  const toArray = (value?: string[] | string | null) => {
    if (!value) return [];
    if (Array.isArray(value)) {
      return value.filter(
        (item) => typeof item === "string" && item.trim().length > 0
      );
    }
    return value
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  };

  useEffect(() => {
    if (!roomId) {
      setError("방을 찾을 수 없습니다.");
      setIsLoading(false);
      return;
    }

    const fetchRoom = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const { data } = await api.get<RoomDetailApiResponse>(
          `/rooms/${roomId}`
        );
        setRoomHostId(data.hostId ?? null);
        setOwnerUserId(data.hostUserId ?? null);

        const statusKey =
          reverseAvailabilityStatusMap[data.availabilityStatus ?? 1] ??
          "AVAILABLE";

        const nextValues: FormValues = {
          title: data.title ?? "",
          rentPrice:
            typeof data.rentPrice === "number" ? String(data.rentPrice) : "",
          deposit:
            typeof data.deposit === "number" ? String(data.deposit) : "",
          type: data.type ?? "원룸",
          availabilityStatus: statusKey,
          address: data.address ?? "",
          latitude:
            typeof data.latitude === "number" ? String(data.latitude) : "",
          longitude:
            typeof data.longitude === "number" ? String(data.longitude) : "",
          preferredGender: data.preferredGender ?? "",
          preferredAge: data.preferredAge ?? "",
          totalMembers:
            data.totalMembers != null ? String(data.totalMembers) : "",
          description: data.description ?? "",
          maintenanceMode: data.maintenanceIncluded === true ? "included" : data.maintenanceIncluded === false ? "separate" : "",
          maintenanceFee: data.maintenanceFee != null ? String(data.maintenanceFee) : "",
          minStayMonths: data.minStayMonths ? String(data.minStayMonths) : "",
          houseRules: data.houseRules ?? "",
          videoUrl: data.videoUrl ?? "",
        };

        setSelectedLifestyle(toArray(data.lifestyle));
        setSelectedFacilities(toArray(data.options));
        initialLifestyleRef.current = toArray(data.lifestyle);
        initialFacilitiesRef.current = toArray(data.options);
        lastValuesRef.current = nextValues;
        reset(nextValues);
        setImages([]);
        const urls =
          data.images?.map((img) => img.imageUrl).filter((u): u is string => Boolean(u)) ??
          data.imageUrls ??
          [];
        initialImagesRef.current = urls;
        initialLocationRef.current = { address: nextValues.address ?? "", latitude: nextValues.latitude ?? "", longitude: nextValues.longitude ?? "" };
        setExistingImages(urls);
      } catch (err) {
        const message = apiErrorMessage(err, "방 정보를 불러오지 못했습니다.");
        setError(message);
      } finally {
        setIsLoading(false);
      }
    };

    fetchRoom();
  }, [roomId, reset]);

  const canSubmit = Boolean(roomHostId && canManageRoom);

  const handleReset = () => {
    if (lastValuesRef.current) {
      reset(lastValuesRef.current);
    }
    setImages([]);
    setExistingImages([...initialImagesRef.current]);
    setSelectedLifestyle([...initialLifestyleRef.current]);
    setSelectedFacilities([...initialFacilitiesRef.current]);
  };


  const handleDeleteRoom = async () => {
    if (!roomId) return;
    if (!canManageRoom) {
      alert("이 방을 삭제할 권한이 없습니다.");
      return;
    }
    if (
      !window.confirm(
        "이 방을 삭제할까요? 삭제하면 되돌릴 수 없습니다."
      )
    ) {
      return;
    }
    try {
      await api.delete(`/rooms/${roomId}`);
      alert("방이 삭제되었습니다.");
      navigate("/rooms", { replace: true });
    } catch (err) {
      const message = apiErrorMessage(err, "방을 삭제하는 중 오류가 발생했습니다.");
      alert(message);
    }
  };

  const onSubmit = async (values: FormValues) => {
    if (!roomId || !roomHostId) {
      alert("방 정보를 아직 불러오지 못했어요. 새로고침한 뒤 다시 저장해 주세요.");
      return;
    }
    if (!canManageRoom) {
      alert("이 방을 수정할 권한이 없습니다.");
      return;
    }

    try {
      const rentPrice = toAmount(values.rentPrice);
      const deposit = toAmount(values.deposit);
      let latitudeValue =
        values.latitude && values.latitude.trim().length > 0
          ? Number(values.latitude)
          : undefined;
      let longitudeValue =
        values.longitude && values.longitude.trim().length > 0
          ? Number(values.longitude)
          : undefined;

      // 지도 검색으로 좌표·'시도 시군구'를 얻고, 시·구가 빠진 짧은 주소는 전체 주소로 바꾼다 (안전도 계산용)
      const addressInfo = values.address ? await lookupAddress(values.address) : null;
      const addressValue = preferFullAddress(values.address, addressInfo);
      const regionValue =
        addressInfo?.region ??
        (latitudeValue !== undefined && longitudeValue !== undefined
          ? await regionFromCoords(latitudeValue, longitudeValue)
          : null);
      // 주소를 바꿨는데 좌표는 예전 그대로면, 새 주소의 좌표를 쓴다 (지도 위치·가까운 역·안전도가 새 주소 기준이 되도록)
      const init = initialLocationRef.current;
      const addressChanged = (values.address ?? "").trim() !== (init.address ?? "").trim();
      const coordsUntouched = (values.latitude ?? "") === init.latitude && (values.longitude ?? "") === init.longitude;
      if (addressChanged && coordsUntouched && addressInfo) {
        latitudeValue = addressInfo.lat;
        longitudeValue = addressInfo.lng;
      }
      if ((latitudeValue === undefined || longitudeValue === undefined) && addressInfo) {
        latitudeValue = addressInfo.lat;
        longitudeValue = addressInfo.lng;
      }

      if (Number.isNaN(rentPrice)) {
        throw new Error("월세 값이 올바르지 않습니다.");
      }
      if (latitudeValue !== undefined && Number.isNaN(latitudeValue)) {
        throw new Error("위도 값이 올바르지 않습니다.");
      }
      if (longitudeValue !== undefined && Number.isNaN(longitudeValue)) {
        throw new Error("경도 값이 올바르지 않습니다.");
      }

      const availabilityCode =
        availabilityStatusMap[
          values.availabilityStatus as RoomAvailabilityStatus
        ] ?? 0;

      const totalMembersValue =
        values.totalMembers && values.totalMembers.trim().length > 0
          ? Number(values.totalMembers)
          : null;

      const options = selectedFacilities;
      const lifestyle = selectedLifestyle;

      const payload: RoomRequestPayload = {
        hostId: roomHostId,
        title: values.title,
        rentPrice,
        deposit,  // 서버에 보내기
        address: addressValue,
        region: regionValue ?? undefined,
        type: values.type,
        latitude: latitudeValue ?? null,
        longitude: longitudeValue ?? null,
        availabilityStatus: availabilityCode,
        description: values.description,
        preferredGender: values.preferredGender ?? "",
        preferredAge: values.preferredAge ?? "",
        totalMembers: totalMembersValue,
        options,
        lifestyle,
        houseRules: values.houseRules?.trim() || null,
        videoUrl: values.videoUrl?.trim() || null,
        ...extraPayload(values),
      };
      if (latitudeValue != null && longitudeValue != null) {
        const st = await nearestStation(Number(latitudeValue), Number(longitudeValue));
        if (st) {
          payload.nearestStation = st.name;
          payload.stationDistanceM = st.distanceM;
        }
      }

      await api.put(`/rooms/${roomId}`, payload);

      const imagesChanged =
        images.length > 0 ||
        existingImages.length !== initialImagesRef.current.length ||
        existingImages.some((u, i) => u !== initialImagesRef.current[i]);
      if (imagesChanged) {
        const formData = new FormData();
        formData.append("mode", "merge");
        existingImages.forEach((url) => formData.append("keep", url));
        images.forEach((file) => formData.append("files", file));
        await api.post(`/rooms/${roomId}/images`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      }

      alert("방 정보가 수정되었습니다.");
      navigate(`/rooms/${roomId}`, { replace: true });
    } catch (err) {
      const message = apiErrorMessage(err, "방 정보를 수정하는 중 오류가 발생했습니다.");
      alert(message);
    }
  };

  if (isLoading) {
    return (
      <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh" }}>
        <SiteHeader activePath="/rooms" />
        <Container sx={{ py: 8 }}>
          <Stack alignItems="center" spacing={2}>
            <CircularProgress />
            <Typography color="text.secondary">
              방 정보를 불러오는 중입니다...
            </Typography>
          </Stack>
        </Container>
        <SiteFooter />
      </Box>
    );
  }

  if (error) {
    return (
      <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh" }}>
        <SiteHeader activePath="/rooms" />
        <Container sx={{ py: 8 }} maxWidth="sm">
          <Paper sx={{ p: 4, borderRadius: 4 }}>
            <Stack spacing={2} alignItems="center">
              <Typography variant="h6" color="error" fontWeight={700}>
                방 정보를 가져오지 못했습니다
              </Typography>
              <Typography color="text.secondary" textAlign="center">
                {error}
              </Typography>
              <Button variant="contained" onClick={() => navigate("/rooms")}>
                방 목록으로 돌아가기
              </Button>
            </Stack>
          </Paper>
        </Container>
        <SiteFooter />
      </Box>
    );
  }

  if (!canManageRoom) {
    return (
      <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh" }}>
        <SiteHeader activePath="/rooms" />
        <Container sx={{ py: 8 }} maxWidth="sm">
          <Alert severity="warning">
            방 수정 권한이 없습니다. 호스트 본인 또는 관리자만 수정할 수
            있습니다.
          </Alert>
          <Button
            sx={{ mt: 2 }}
            variant="contained"
            onClick={() => navigate("/rooms")}
          >
            방 목록으로 돌아가기
          </Button>
        </Container>
        <SiteFooter />
      </Box>
    );
  }

  return (
    <Box sx={{ bgcolor: "#f4f6fb", minHeight: "100vh" }}>
      <SiteHeader activePath="/rooms" />
      <Container maxWidth="md" sx={{ py: { xs: 6, md: 8 } }}>
        <Stack spacing={3}>
          <Stack spacing={1}>
            <Typography variant="h4" fontWeight={800}>
              방 정보 수정
            </Typography>
            <Typography color="text.secondary">
              방 제목, 가격, 주소 및 상세 설명을 수정할 수 있습니다.
            </Typography>
          </Stack>

          <Paper
            sx={{
              p: { xs: 3, md: 4 },
              borderRadius: 4,
              boxShadow: "0 24px 48px rgba(15, 40, 105, 0.08)",
            }}
          >
            <Box component="form" onSubmit={handleSubmit(onSubmit)}>
              <Stack spacing={4}>
                <SectionTitle
                  icon={<HomeWork color="primary" />}
                  title="기본 정보"
                />
                <Grid container spacing={3}>
                  <Grid xs={12}>
                    <FormTextField
                      name="title"
                      control={control}
                      label="방 제목"
                      placeholder="예: 홍대입구역 도보 3분 원룸"
                    />
                  </Grid>
                  <Grid xs={12} sm={6}>
                    <FormTextField
                      name="rentPrice"
                      control={control}
                      label="월세"
                      placeholder="예: 550000"
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">₩</InputAdornment>
                        ),
                      }}
                    />
                  </Grid>

                  <Grid xs={12} sm={6}>
                    <FormTextField
                      name="deposit"
                      control={control}
                      label="보증금"
                      placeholder="예: 10000000"
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">₩</InputAdornment>
                        ),
                      }}
                    />
                  </Grid>

                  <Grid xs={12} sm={6}>
                    <FormTextField
                      name="type"
                      control={control}
                      label="방 유형"
                      select
                    >
                      {roomTypes.map((item) => (
                        <MenuItem key={item.value} value={item.value}>
                          {item.label}
                        </MenuItem>
                      ))}
                    </FormTextField>
                  </Grid>
                  <Grid xs={12} sm={6}>
                    <FormTextField
                      name="availabilityStatus"
                      control={control}
                      label="모집 상태"
                      select
                    >
                      {availabilityOptions.map((item) => (
                        <MenuItem key={item.value} value={item.value}>
                          {item.label}
                        </MenuItem>
                      ))}
                    </FormTextField>
                  </Grid>
                  <Grid xs={12} sm={6}>
                    <FormTextField
                      name="address"
                      control={control}
                      label="주소"
                      placeholder="예: 서울 마포구 양화로 45"
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">
                            <LocationOn />
                          </InputAdornment>
                        ),
                      }}
                    />
                  </Grid>
                  <Grid xs={12} sm={6}>
                    <FormTextField
                      name="latitude"
                      control={control}
                      label="위도"
                      placeholder="37.12345"
                    />
                  </Grid>
                  <Grid xs={12} sm={6}>
                    <FormTextField
                      name="longitude"
                      control={control}
                      label="경도"
                      placeholder="126.98765"
                    />
                  </Grid>
                </Grid>

                <SectionTitle title="룸메이트 조건" />
                <Grid container spacing={3}>
                  <Grid xs={12} sm={4}>
                    <FormTextField
                      name="preferredGender"
                      control={control}
                      label="선호 성별"
                      select
                    >
                      {preferredGenderOptions.map((option) => (
                        <MenuItem key={option.value} value={option.value}>
                          {option.label}
                        </MenuItem>
                      ))}
                    </FormTextField>
                  </Grid>
                  <Grid xs={12} sm={4}>
                    <FormTextField
                      name="preferredAge"
                      control={control}
                      label="선호 연령대"
                      select
                    >
                      {preferredAgeOptions.map((option) => (
                        <MenuItem key={option.value} value={option.value}>
                          {option.label}
                        </MenuItem>
                      ))}
                    </FormTextField>
                  </Grid>
                  <Grid xs={12} sm={4}>
                    <FormTextField
                      name="totalMembers"
                      control={control}
                      label="총 인원수"
                      select
                    >
                      {totalMemberOptions.map((option) => (
                        <MenuItem key={option.value} value={option.value}>
                          {option.label}
                        </MenuItem>
                      ))}
                    </FormTextField>
                  </Grid>
                </Grid>

                <SectionTitle title="생활 패턴" />
                <CheckboxGroup
                  options={lifestyleOptions}
                  selected={selectedLifestyle}
                  onToggle={(option) =>
                    toggleSelection(option, setSelectedLifestyle)
                  }
                />

                <SectionTitle title="부가 옵션" />
                <CheckboxGroup
                  options={facilityOptions}
                  selected={selectedFacilities}
                  onToggle={(option) =>
                    toggleSelection(option, setSelectedFacilities)
                  }
                />

                <SectionTitle title="상세 설명" />
                <FormTextField
                  name="description"
                  control={control}
                  label="상세 설명"
                  placeholder="방 구조, 주변 환경, 생활 규칙 등을 자세히 작성해주세요."
                  multiline
                  minRows={6}
                />

                <SectionTitle title="비용 · 거주 조건" />
                <RoomExtraFields control={control} />

                <SectionTitle title="생활 규칙" />
                <FormTextField
                  name="houseRules"
                  control={control}
                  label="생활 규칙 (선택)"
                  placeholder={"한 줄에 하나씩 적어주세요.\n예: 밤 11시 이후에는 조용히\n실내 흡연 금지"}
                  multiline
                  minRows={4}
                />

                <SectionTitle title="영상 투어" />
                <FormTextField
                  name="videoUrl"
                  control={control}
                  label="영상 투어 링크 (선택)"
                  placeholder="https://youtu.be/... 또는 https://vimeo.com/..."
                  helperText="방을 둘러보는 영상을 YouTube(일부 공개도 가능)나 Vimeo에 올리고 링크를 넣으면 상세 페이지에 바로 보여요."
                />

                <SectionTitle title="이미지 업로드" />
                <RoomImagePicker
                  files={images}
                  onFilesChange={setImages}
                  existing={existingImages}
                  onExistingChange={setExistingImages}
                />

                <Stack
                  direction={{ xs: "column", sm: "row" }}
                  spacing={2}
                  justifyContent="flex-end"
                  flexWrap="wrap"
                >
                  <Button variant="text" onClick={handleReset}>
                    변경 취소
                  </Button>
                  <Button
                    type="submit"
                    variant="contained"
                    sx={{ minWidth: 180 }}
                    disabled={isSubmitting || !canSubmit}
                  >
                    {isSubmitting ? "수정 중..." : "방 정보 저장"}
                  </Button>
                  {canManageRoom && (
                    <Button
                      variant="outlined"
                      color="error"
                      onClick={handleDeleteRoom}
                      disabled={isSubmitting}
                    >
                      삭제
                    </Button>
                  )}
                </Stack>
              </Stack>
            </Box>
          </Paper>
        </Stack>
      </Container>
      <SiteFooter />
    </Box>
  );
}

function SectionTitle({
  icon,
  title,
}: {
  icon?: React.ReactNode;
  title: string;
}) {
  return (
    <Stack direction="row" spacing={1} alignItems="center">
      {icon}
      <Typography variant="h6" fontWeight={700}>
        {title}
      </Typography>
    </Stack>
  );
}

function CheckboxGroup({
  options,
  selected,
  onToggle,
}: {
  options: string[];
  selected: string[];
  onToggle: (option: string) => void;
}) {
  return (
    <Grid container spacing={1.5}>
      {options.map((option) => (
        <Grid xs={12} sm={6} md={3} key={option}>
          <FormControlLabel
            control={
              <Checkbox
                checked={selected.includes(option)}
                onChange={() => onToggle(option)}
              />
            }
            label={option}
          />
        </Grid>
      ))}
    </Grid>
  );
}
