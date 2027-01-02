
import {
  Component,
  ElementRef,
  ViewChild,
  OnDestroy
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';

import { environment } from '../../core/environments/environment';

@Component({
  selector: 'app-student-register',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink
  ],
  templateUrl: './student-register.html',
  styleUrls: ['./student-register.css']
})
export class StudentRegister implements OnDestroy {

  @ViewChild('video') video!: ElementRef<HTMLVideoElement>;
  @ViewChild('canvas') canvas!: ElementRef<HTMLCanvasElement>;

  private readonly API =
    `${environment.apiUrl}/student-auth/registration`;

  student = {
    studentName: '',
    email: '',
    mobileNumber: '',
    department: '',
    studentClass: ''
  };

  otp = '';

  cameraStarted = false;
  showCamera = false;
  showOtp = false;

  registrationCompleted = false;
  approvalRequested = false;

  otpEmailSent = true;

  loading = false;

  message = '';
  errorMessage = '';
  emailHint = '';

  private stream?: MediaStream;

  constructor(
    private http: HttpClient,
    private router: Router
  ) {}

  // ======================================
  // STEP 1: CHECK AUTHORIZED STUDENT
  // ======================================

  checkRegistration(): void {

    if (this.loading) {
      return;
    }

    this.message = '';
    this.errorMessage = '';

    if (
      !this.student.studentName.trim() ||
      !this.student.email.trim() ||
      !this.student.mobileNumber.trim() ||
      !this.student.department.trim() ||
      !this.student.studentClass.trim()
    ) {
      this.errorMessage = 'Please fill in all student details.';
      return;
    }

    this.loading = true;

    this.http.post<any>(
      `${this.API}/check`,
      this.student
    ).subscribe({

      next: (response) => {

        this.loading = false;

        const status = response.status;

        if (status === 'APPROVED') {

          this.registrationCompleted = true;

          this.message =
            'Face registration is already completed. Please use Student Login.';

          return;
        }

        if (status === 'PENDING') {

          this.showCamera = false;
          this.showOtp = true;
          this.otpEmailSent = true;

          this.message =
            'Your registration is pending. You can verify OTP or request librarian approval.';

          return;
        }

        if (status === 'REJECTED') {

          this.errorMessage =
            'Your registration was rejected. Please contact the librarian.';

          return;
        }

        if (status === 'NOT_REGISTERED') {

          this.showOtp = false;
          this.showCamera = true;

          this.message =
            'Student record verified. Please capture your face.';

          return;
        }

        this.errorMessage =
          response.message || 'Unable to verify student details.';
      },

      error: (error) => {

        this.loading = false;

        this.errorMessage =
          error.error?.message || 'Student verification failed.';
      }

    });
  }

  // ======================================
  // STEP 2: START CAMERA
  // ======================================

  async startCamera(): Promise<void> {

    if (this.loading || this.cameraStarted) {
      return;
    }

    this.errorMessage = '';

    try {

      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user'
        },
        audio: false
      });

      this.cameraStarted = true;

      setTimeout(() => {

        if (this.video?.nativeElement && this.stream) {

          this.video.nativeElement.srcObject = this.stream;

          this.video.nativeElement.play().catch(() => {});
        }

      }, 100);

    } catch (error) {

      this.stopCamera();

      this.errorMessage =
        'Unable to access camera. Please allow camera permission.';
    }
  }

  // ======================================
  // STEP 3: CAPTURE FACE AND REGISTER
  // ======================================

  captureAndRegister(): void {

    // Prevent duplicate registration requests.
    if (this.loading) {
      return;
    }

    this.errorMessage = '';
    this.message = '';

    if (!this.video?.nativeElement || !this.canvas?.nativeElement) {

      this.errorMessage = 'Camera is not ready.';
      return;
    }

    const videoElement = this.video.nativeElement;
    const canvasElement = this.canvas.nativeElement;

    if (
      videoElement.videoWidth === 0 ||
      videoElement.videoHeight === 0
    ) {

      this.errorMessage = 'Please wait until the camera is ready.';
      return;
    }

    canvasElement.width = videoElement.videoWidth;
    canvasElement.height = videoElement.videoHeight;

    const context = canvasElement.getContext('2d');

    if (!context) {

      this.errorMessage = 'Unable to capture image.';
      return;
    }

    context.drawImage(
      videoElement,
      0,
      0,
      canvasElement.width,
      canvasElement.height
    );

    // Set loading BEFORE asynchronous toBlob().
    this.loading = true;

    canvasElement.toBlob((blob) => {

      if (!blob) {

        this.loading = false;
        this.errorMessage = 'Image capture failed.';
        return;
      }

      if (blob.size > 5 * 1024 * 1024) {

        this.loading = false;
        this.errorMessage = 'Image size must be below 5 MB.';
        return;
      }

      const formData = new FormData();

      formData.append(
        'studentName',
        this.student.studentName.trim()
      );

      formData.append(
        'email',
        this.student.email.trim()
      );

      formData.append(
        'mobileNumber',
        this.student.mobileNumber.trim()
      );

      formData.append(
        'department',
        this.student.department.trim()
      );

      formData.append(
        'studentClass',
        this.student.studentClass.trim()
      );

      formData.append(
        'image',
        blob,
        'student-registration.jpg'
      );

      this.http.post<any>(
        `${this.API}/face`,
        formData
      ).subscribe({

        next: (response) => {

          this.loading = false;

          this.stopCamera();

          this.showCamera = false;
          this.showOtp = true;

          this.otp = '';

          this.emailHint = response.emailHint || '';

          this.otpEmailSent = response.emailSent !== false;

          this.message =
            response.message ||
            'Face captured successfully.';

          if (!this.otpEmailSent) {

            this.message =
              'Face captured successfully, but OTP email could not be sent. Please request librarian approval.';
          }

        },

        error: (error) => {

          this.loading = false;

          this.errorMessage =
            error.error?.message || 'Face registration failed.';
        }

      });

    }, 'image/jpeg', 0.85);
  }

  // ======================================
  // STEP 4: VERIFY EMAIL OTP
  // ======================================

  verifyOtp(): void {

    if (this.loading) {
      return;
    }

    this.errorMessage = '';
    this.message = '';

    if (!this.otpEmailSent) {

      this.errorMessage =
        'OTP email is unavailable. Please request librarian approval.';

      return;
    }

    if (!/^\d{6}$/.test(this.otp.trim())) {

      this.errorMessage = 'Please enter a valid 6-digit OTP.';
      return;
    }

    this.loading = true;

    const payload = {
      ...this.student,
      otp: this.otp.trim()
    };

    this.http.post<any>(
      `${this.API}/verify-otp`,
      payload
    ).subscribe({

      next: (response) => {

        this.loading = false;

        this.showOtp = false;
        this.registrationCompleted = true;

        this.message =
          response.message ||
          'Registration completed successfully. You can now login.';
      },

      error: (error) => {

        this.loading = false;

        this.errorMessage =
          error.error?.message || 'OTP verification failed.';
      }

    });
  }

  // ======================================
  // STEP 5: RESEND OTP
  // ======================================

  resendOtp(): void {

    if (this.loading) {
      return;
    }

    this.errorMessage = '';
    this.message = '';

    if (!this.otpEmailSent) {

      this.errorMessage =
        'OTP email is unavailable. Please request librarian approval.';

      return;
    }

    this.loading = true;

    this.http.post<any>(
      `${this.API}/resend-otp`,
      this.student
    ).subscribe({

      next: (response) => {

        this.loading = false;

        this.emailHint =
          response.emailHint || this.emailHint;

        this.otpEmailSent = true;

        this.message =
          response.message ||
          'A new OTP has been sent to your email.';
      },

      error: (error) => {

        this.loading = false;

        const retryAfter = error.error?.retryAfter;

        if (error.status === 502) {
          this.otpEmailSent = false;
        }

        this.errorMessage = retryAfter
          ? `Please wait ${retryAfter} seconds before requesting another OTP.`
          : error.error?.message || 'Unable to resend OTP.';
      }

    });
  }

  // ======================================
  // STEP 6: REQUEST LIBRARIAN APPROVAL
  // ======================================

  requestLibrarianApproval(): void {

    if (this.loading) {
      return;
    }

    this.errorMessage = '';
    this.message = '';

    this.loading = true;

    this.http.post<any>(
      `${this.API}/request-librarian-approval`,
      this.student
    ).subscribe({

      next: (response) => {

        this.loading = false;

        this.stopCamera();

        this.showCamera = false;
        this.showOtp = false;

        this.registrationCompleted = false;
        this.approvalRequested = true;

        this.otp = '';

        this.message =
          response.message ||
          'Your approval request has been sent to the librarian successfully.';
      },

      error: (error) => {

        this.loading = false;

        this.errorMessage =
          error.error?.message ||
          'Unable to request librarian approval. Please try again.';
      }

    });
  }

  // ======================================
  // STOP CAMERA
  // ======================================

  stopCamera(): void {

    if (this.stream) {

      this.stream.getTracks().forEach(track => track.stop());

      this.stream = undefined;
    }

    if (this.video?.nativeElement) {
      this.video.nativeElement.srcObject = null;
    }

    this.cameraStarted = false;
  }

  // ======================================
  // BACK TO LOGIN
  // ======================================

  goToLogin(): void {

    this.stopCamera();

    this.router.navigate(['/student/login']);
  }

  // ======================================
  // COMPONENT DESTROY
  // ======================================

  ngOnDestroy(): void {

    this.stopCamera();
  }

}
