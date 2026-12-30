
import {
  Component,
  ElementRef,
  OnDestroy,
  ViewChild
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-face-detection',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './face-detection.html',
  styleUrls: ['./face-detection.css']
})
export class FaceDetection implements OnDestroy {

  @ViewChild('videoElement')
  videoElement?: ElementRef<HTMLVideoElement>;

  @ViewChild('canvasElement')
  canvasElement?: ElementRef<HTMLCanvasElement>;

  cameraActive = false;
  captured = false;
  loading = false;

  message = 'Start your camera to continue.';
  photoPreview = '';

  countdown = 5;
  verificationCompleted = false;

  private stream?: MediaStream;

  private redirectTimer?: ReturnType<typeof setTimeout>;
  private countdownTimer?: ReturnType<typeof setInterval>;

  constructor(
    private router: Router,
    private auth: AuthService
  ) {}

  // ======================================
  // START CAMERA
  // ======================================

  async startCamera(): Promise<void> {

    if (this.verificationCompleted) return;

    try {

      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
        audio: false
      });

      this.cameraActive = true;
      this.captured = false;
      this.photoPreview = '';

      this.message =
        'Camera started. Position your face inside the frame.';

      setTimeout(() => {

        if (this.videoElement?.nativeElement && this.stream) {

          this.videoElement.nativeElement.srcObject = this.stream;

        }

      });

    } catch (error) {

      console.error('Camera error:', error);

      this.message =
        'Camera permission denied or camera is unavailable. Please allow camera access.';

    }

  }

  // ======================================
  // CAPTURE PHOTO
  // ======================================

  capturePhoto(): void {

    const video = this.videoElement?.nativeElement;
    const canvas = this.canvasElement?.nativeElement;

    if (!video || !canvas || !this.cameraActive) {

      this.message = 'Please start the camera first.';
      return;

    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext('2d');

    if (!context) {

      this.message = 'Unable to capture image.';
      return;

    }

    context.drawImage(
      video,
      0,
      0,
      canvas.width,
      canvas.height
    );

    this.photoPreview = canvas.toDataURL('image/png');

    this.captured = true;

    this.message =
      'Photo captured successfully.';

    this.stopCamera();

  }

  // ======================================
  // RETAKE PHOTO
  // ======================================

  retakePhoto(): void {

    if (this.verificationCompleted) return;

    this.captured = false;
    this.photoPreview = '';

    this.startCamera();

  }

  // ======================================
  // COMPLETE VERIFICATION
  // ======================================

  continueToDashboard(): void {

    if (!this.captured) {

      this.message = 'Please capture your photo first.';
      return;

    }

    if (this.loading) return;

    this.loading = true;

    this.stopCamera();

    this.message = 'Verification completed successfully!';

    setTimeout(() => {

      this.verificationCompleted = true;

      this.loading = false;

      this.countdown = 5;

      this.message =
        'Your task has been completed successfully. You will be logged out automatically.';

      this.startAutoLogoutCountdown();

    }, 1000);

  }

  // ======================================
  // AUTOMATIC LOGOUT COUNTDOWN
  // ======================================

  private startAutoLogoutCountdown(): void {

    this.countdownTimer = setInterval(() => {

      this.countdown--;

      if (this.countdown <= 0) {

        this.clearCountdown();

        this.logoutAndRedirect();

      }

    }, 1000);

  }

  // ======================================
  // LOGOUT AND REDIRECT
  // ======================================

  private logoutAndRedirect(): void {

    this.stopCamera();

    this.clearCountdown();

    this.auth.logout();

    this.router.navigate(['/student/login'], {
      replaceUrl: true
    });

  }

  // ======================================
  // STOP CAMERA
  // ======================================

  stopCamera(): void {

    this.stream?.getTracks().forEach(track => track.stop());

    this.stream = undefined;

    this.cameraActive = false;

  }

  // ======================================
  // BACK TO DASHBOARD
  // ======================================

  goToDashboard(): void {

    if (this.verificationCompleted) return;

    this.stopCamera();

    this.router.navigate(['/student/dashboard']);

  }

  // ======================================
  // CLEAR TIMERS
  // ======================================

  private clearCountdown(): void {

    if (this.countdownTimer) {

      clearInterval(this.countdownTimer);

      this.countdownTimer = undefined;

    }

    if (this.redirectTimer) {

      clearTimeout(this.redirectTimer);

      this.redirectTimer = undefined;

    }

  }

  // ======================================
  // COMPONENT DESTROY
  // ======================================

  ngOnDestroy(): void {

    this.stopCamera();

    this.clearCountdown();

  }

}
