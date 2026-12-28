
import {
  Component,
  ElementRef,
  ViewChild,
  OnDestroy
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';

import {
  AuthService,
  AuthResponse
} from '../../core/services/auth.service';

@Component({
  selector: 'app-student-login',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './student-login.html',
  styleUrls: ['./student-login.css']
})
export class StudentLogin implements OnDestroy {

  @ViewChild('video')
  video!: ElementRef<HTMLVideoElement>;

  @ViewChild('canvas')
  canvas!: ElementRef<HTMLCanvasElement>;

  stream?: MediaStream;

  cameraStarted = false;
  loading = false;
  message = '';
  errorMessage = '';

  constructor(
    private auth: AuthService,
    private router: Router
  ) {}

  // ======================================
  // START CAMERA
  // ======================================

  async startCamera(): Promise<void> {

    this.message = '';
    this.errorMessage = '';

    if (!navigator.mediaDevices?.getUserMedia) {
      this.errorMessage =
        'Camera is not supported by this browser or connection.';
      return;
    }

    try {

      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: 640,
          height: 480
        },
        audio: false
      });

      this.video.nativeElement.srcObject = this.stream;

      await this.video.nativeElement.play();

      this.cameraStarted = true;

    } catch (error) {

      console.error('Camera error:', error);

      this.errorMessage =
        'Camera access failed. Allow camera permission and try again.';

    }
  }

  // ======================================
  // STOP CAMERA
  // ======================================

  stopCamera(): void {

    this.stream?.getTracks().forEach(track => track.stop());

    this.stream = undefined;
    this.cameraStarted = false;
  }

  // ======================================
  // CAPTURE AND RECOGNIZE FACE
  // ======================================

  captureAndRecognize(): void {

    if (
      !this.cameraStarted ||
      !this.video?.nativeElement ||
      !this.canvas?.nativeElement
    ) {
      this.errorMessage = 'Please start the camera first.';
      return;
    }

    if (this.loading) {
      return;
    }

    const video = this.video.nativeElement;
    const canvas = this.canvas.nativeElement;

    if (!video.videoWidth || !video.videoHeight) {
      this.errorMessage = 'Camera is not ready. Please try again.';
      return;
    }

    this.loading = true;
    this.message = 'Recognizing your face...';
    this.errorMessage = '';

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext('2d');

    if (!context) {

      this.loading = false;
      this.message = '';
      this.errorMessage = 'Unable to capture image.';
      return;
    }

    context.drawImage(video, 0, 0);

    canvas.toBlob(blob => {

      if (!blob) {

        this.loading = false;
        this.message = '';
        this.errorMessage = 'Image capture failed.';
        return;
      }

      if (blob.size > 5 * 1024 * 1024) {

        this.loading = false;
        this.message = '';
        this.errorMessage = 'Image is larger than 5MB.';
        return;
      }

      this.auth.recognizeStudent(blob).subscribe({

        next: (response: AuthResponse) => {

          this.loading = false;
          this.message = '';

          if (
            !response.success ||
            !response.token ||
            !response.student
          ) {

            this.errorMessage = 'Student verification failed.';
            return;
          }

          this.stopCamera();

          this.router.navigate(['/student/dashboard']);

        },

        error: (err: any) => {

          this.loading = false;
          this.message = '';

          this.errorMessage =
            err?.error?.message ||
            err?.message ||
            'Face not recognized. Please try again or contact the librarian.';

        }

      });

    }, 'image/jpeg', 0.85);
  }

  // ======================================
  // COMPONENT DESTROY
  // ======================================

  ngOnDestroy(): void {
    this.stopCamera();
  }
}
