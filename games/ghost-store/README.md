# 귀신도 편의점에 옵니다 — 3D 웹게임

## 설치 및 실행 (Windows PowerShell)
1. Node.js LTS 설치: https://nodejs.org/
2. 압축을 풀고 VS Code에서 `ghost-convenience-3d` 폴더 열기
3. 터미널에서 다음 실행:

```powershell
npm.cmd install
npm.cmd run dev
```

4. 터미널에 표시되는 주소(일반적으로 http://localhost:5173)를 브라우저에서 열기

## 하나의 게임 월드
- PC에서 게임 화면을 드래그해 플레이어 시점을 돌립니다. I/J/K/L 키와 게임패드 오른쪽 스틱도 시점을 조작합니다.
- 휴대폰의 **CCTV** 버튼은 실제 후면 카메라를 실행합니다. 영상은 휴대폰 화면에만 표시되며 PC나 외부 서버로 전송하지 않습니다.
- TensorFlow.js COCO-SSD가 카메라 영상에서 사람으로 추정한 위치를 찾으면, 그 영역을 어두운 사각형으로 가리고 PC의 손님 데이터에 따라 사람 3D 모델 또는 귀신 이미지 하나를 표시합니다. 인식은 부정확할 수 있으며 화면 속 게임 손님과 실제 사람을 구별하지 못합니다. 노트북 손님을 비춰 주세요.
- 귀신 여부는 PC 게임 데이터에 따른 연출이며 실제 귀신 탐지나 공간 고정 WebXR이 아닙니다. 인식하지 못하면 캐릭터가 표시되지 않습니다.
- 게임 손님 캐릭터는 CCTV를 여는 동안 손님당 한 번 최대 3초간 표시됩니다. 인식이 잠시 끊겨도 최대 1.5초간 유지하며, 같은 손님을 다시 확인하려면 CCTV를 닫고 다시 엽니다. 사용 시간은 1–2라운드 5초, 3–4라운드 4초, 5–6라운드 3초, 7–8라운드 2초, 이후 1초입니다. 시간이 먼저 끝나면 캐릭터도 함께 종료됩니다. 인식 모델 속도가 느리거나 사람을 찾지 못하면 제한 시간 안에 표시되지 않을 수 있습니다.
- 기존 CCTV 월드의 무작위 귀신 출현은 비활성화되어 있습니다. 오판이나 시간 초과에만 귀신 사진 점프스케어가 실행됩니다.
- 현재 CCTV에는 사진 촬영·휴대폰 LED·WebXR이 연결되지 않습니다.
- 모든 손님은 같은 외형으로 계산대 앞에서 바로 대기합니다. 학생, 중년, 노인별 독립 모델이나 자연스러운 골격 보행 애니메이션은 제공하지 않습니다.

### Android USB 디버깅으로 테스트
USB 디버깅을 허용한 Android 기기와 Android SDK Platform Tools가 필요합니다. PC에서 아래 명령을 실행하면 스마트폰 Chrome의 `localhost`가 PC 개발 서버로 연결됩니다. 기존 포트 전달이 있다면 먼저 `adb reverse --list`로 확인하세요.

```powershell
adb reverse tcp:5173 tcp:5173
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

PC에서 게임을 시작하고 **휴대폰 연결**을 누릅니다. 스마트폰 Chrome에서 `http://localhost:5173/cctv`를 열어 8자리 코드를 입력하고 **연결**을 누릅니다. 준비가 끝나면 카메라가 열리고 권한을 요청합니다. 닫은 후 다시 보려면 **CCTV**를 누릅니다. 이 연결은 게임 상태만 전달하며 카메라 영상이나 사진을 보내지 않습니다.

연결 후 인식 모델과 캐릭터 준비가 끝나면 CCTV 버튼이 활성화됩니다. **닫기**, 제한 시간 종료 또는 연결 끊김 시 카메라 트랙과 인식 작업이 종료됩니다. HTTPS 또는 USB로 연결한 `localhost` 보안 컨텍스트가 필요합니다.

상태 조회가 일시적으로 실패하면 CCTV의 남은 시간 안에서 재연결을 시도하고, 이전 손님을 잘못 판별하지 않도록 결과를 숨깁니다. 연결이 복구되면 현재 손님부터 확인합니다. 이미 끝난 손님의 이벤트까지 보관하거나 재생하지는 않습니다.

연결 중계는 이 프로젝트의 Vite 개발 서버 또는 Vite 미리보기 서버에서 실행됩니다. 정적 파일만 별도 호스팅하면 중계 서버가 없어 리모컨이 동작하지 않습니다. 연결 코드를 다른 사람에게 공유하지 마세요. PC에서 **휴대폰 연결 종료**를 누르면 연결을 해제합니다.

사용을 마친 뒤 서버를 종료하고 `adb reverse --remove tcp:5173`으로 이 포트 전달을 제거할 수 있습니다. USB 연결이 끊기면 다시 설정해야 할 수 있습니다.

## 조작
- 키보드: ← → 선택 / Z 계산 / X 퇴치 / Enter 선택 실행 / I J K L 시점.
- 표준 게임패드: 왼쪽 스틱·LB/RB 선택 / A 또는 X 선택 실행 / B 취소 / 오른쪽 스틱 시점 / Start 일시정지.
- **조이스틱 설정**에서 입력 테스트와 선택·취소 버튼 재지정이 가능합니다. 선택·이동·일시정지용 버튼은 중복 지정할 수 없습니다.
- USB 조이스틱이 키보드 장치로 인식되는 경우도 키 지정 가능
- 브라우저 Gamepad API를 사용하므로 연결 후 버튼을 한 번 눌러야 감지될 수 있음
- 오판이나 판단 시간 초과, 근무 제한 시간 종료 시 제공된 귀신 사진 13장 중 하나가 약 2.5초간 표시되고 입력과 게임 진행이 잠시 중단됩니다. 같은 실패에서는 한 번만 실행됩니다. 근무 제한 시간 종료 또는 멘탈 소진이면 연출 후 기존 근무 종료 화면으로 전환합니다. 직전 사진은 다른 사진을 불러올 수 있으면 반복하지 않습니다.

## 현재 구현 범위
- 바닥 타일·오염 PBR 맵, 금속 와이어 진열대와 상품, 냉장 쇼케이스, 유리 출입문, 외부 골목, 실내 환경 반사를 포함한 Three.js 매장
- 실물 POS 계산대, 와이어 진열대, 피부·의상 텍스처가 포함된 인체 GLB를 GLTFLoader로 불러옵니다. 다운로드한 모델은 `public/assets/`에 포함되어 오프라인 빌드에서도 사용됩니다.
- 시작 화면, 검정·짙은 갈색·붉은색 포인트의 심야 HUD, 낡은 벽/바닥 질감과 비네팅, 고정 CCTV 영상, 드문 형광등 깜빡임
- Web Audio로 합성하는 형광등·냉장고 저음, 출입문 차임과 발소리. AUDIO 버튼으로 끌 수 있습니다.
- 기존 손님 판별, 계산/퇴치, 매출·멘탈, 8분 타이머, CCTV, 키보드 및 Gamepad 입력과 버튼 설정
- 백업: `backups/2026-10-20-pre-redesign/` (변경 전 소스, 진입 HTML, 의존성 매니페스트)

## 외부 리소스 및 라이선스
- `concrete_floor_worn_001` PBR 맵 (diffuse, OpenGL normal, roughness, displacement): [Poly Haven](https://polyhaven.com/a/concrete_floor_worn_001), Dimitrios Savva 및 Rico Cilliers, CC0 1.0. 바닥 맵은 2K JPG로 포함됩니다.
- 실물 POS/계산대: [Innerscene - Checkout counter with POS](https://www.innerscene.com/tools/library/3d-parts/checkout-counter-with-pos-original-retail-fixture-3fcfb566), CC0 1.0, 2.440 × 0.940 × 1.335 m.
- 와이어 진열대: [Innerscene - Wire shelving with casters](https://www.innerscene.com/tools/library/3d-parts/wire-shelving-with-casters-f3d7a7e6), CC0 1.0, 0.885 × 0.490 × 1.800 m.
- 사람 모델: [Innerscene - Daniel, 3D person](https://www.innerscene.com/tools/library/3d-parts/daniel-3d-person-standing-casual-f788af5a), MakeHuman CC0 자산 기반, CC0 1.0. 내장 텍스처를 1K로 축소해 포함했습니다.
- 사람 감지: [TensorFlow.js COCO-SSD](https://github.com/tensorflow/tfjs-models/tree/master/coco-ssd), Google LLC, Apache 2.0. 모델 파일과 라이선스는 `public/assets/coco-ssd/`에 포함되어 있으며 영상은 기기에서 처리합니다.
- Innerscene 라이브러리 이용 조건: [CC0 library terms](https://www.innerscene.com/tools/library/terms). 상표가 포함된 원본은 사용하지 않았습니다.

## 다음 개발 단계
- 현재 사람 GLB는 정지 포즈이며 골격/걷기 클립이 없습니다. 여섯 손님은 동일 인체 모델의 변형을 재사용하고 이동 중 루트 흔들림을 적용하므로, 독립적인 실사 인물과 자연스러운 보행 리깅은 미완성입니다.
- 냉장고, 상품, 골목 건물·가로등은 절차적 임시 모델이며, 실물 사진측량 자산이 아닙니다. 소매 공간의 세부 상품/브랜드 모델도 추가 작업이 필요합니다.
- 합성 환경음은 실제 녹음 효과음이 아닙니다. 정전·점프 스케어·사라진 손님의 흔적·엔딩 분기는 미완성입니다.
- CCTV/그림자/대사 단서의 정답 일치 보장, 1레버·2버튼 전체 조작 흐름과 입력 테스트 화면, 브라우저/실기기 Gamepad 호환성 검증이 남아 있습니다.
