
import {
  Component,
  ElementRef,
  ViewChild,
  OnDestroy,
  ChangeDetectorRef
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
  startingCamera = false;
  loading = false;

  message = '';
  errorMessage = '';

  constructor(
    private auth: AuthService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  // ======================================
  // START CAMERA
  // ======================================

  async startCamera(): Promise<void> {

    console.log('START CAMERA BUTTON CLICKED');

    this.message = '';
    this.errorMessage = '';

    if (this.startingCamera || this.loading) {
      return;
    }

    // Check existing stream.
    if (this.stream) {

      const activeTrack = this.stream
        .getVideoTracks()
        .some(track => track.readyState === 'live');

      if (activeTrack) {
        console.log('Camera is already running.');
        return;
      }

      this.stopCamera();
    }

    // Browser camera support check.
    if (
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {

      this.errorMessage =
        'Camera is not supported. Please use Chrome on localhost or HTTPS.';

      return;
    }

    this.startingCamera = true;
    this.message = 'Opening camera...';

    let newStream: MediaStream | undefined;

    try {

      console.log('Requesting webcam access...');

      // Request the default available camera.
      newStream =
        await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false
        });

      console.log('Camera permission granted.');

      this.stream = newStream;

      // Display video element through Angular.
      this.cameraStarted = true;

      this.cdr.detectChanges();

      const videoElement = this.video.nativeElement;

      videoElement.srcObject = newStream;

      videoElement.muted = true;
      videoElement.autoplay = true;
      videoElement.playsInline = true;

      await videoElement.play();

      console.log(
        'Camera successfully started:',
        newStream.getVideoTracks()[0]?.label
      );

      this.message = 'Camera started successfully.';
      this.errorMessage = '';

    } catch (error: any) {

      console.error(
        'CAMERA START ERROR:',
        error
      );

      // Stop partially opened camera.
      newStream?.getTracks().forEach(
        track => track.stop()
      );

      this.stream = undefined;
      this.cameraStarted = false;

      this.message = '';

      if (error?.name === 'NotFoundError') {

        this.errorMessage =
          'No webcam detected by Chrome. Check your camera device.';

      } else if (error?.name === 'NotAllowedError') {

        this.errorMessage =
          'Camera permission denied. Allow camera access in Chrome.';

      } else if (error?.name === 'NotReadableError') {

        this.errorMessage =
          'Camera is busy or unavailable. Close other applications using it.';

      } else if (error?.name === 'OverconstrainedError') {

        this.errorMessage =
          'Your webcam does not support the requested camera settings.';

      } else {

        this.errorMessage =
          error?.message ||
          'Unable to start camera. Please try again.';
      }

    } finally {

      this.startingCamera = false;

      this.cdr.detectChanges();
    }
  }

  // ======================================
  // STOP CAMERA
  // ======================================

  stopCamera(): void {

    console.log('Stopping camera...');

    if (this.stream) {

      this.stream.getTracks().forEach(
        track => track.stop()
      );

      this.stream = undefined;
    }

    if (this.video?.nativeElement) {

      this.video.nativeElement.pause();

      this.video.nativeElement.srcObject = null;
    }

    this.cameraStarted = false;
    this.startingCamera = false;

    this.message = '';

    this.cdr.detectChanges();
  }

  // ======================================
  // CAPTURE AND RECOGNIZE FACE
  // ======================================

  captureAndRecognize(): void {

    console.log('VERIFY FACE BUTTON CLICKED');

    if (
      !this.cameraStarted ||
      !this.video?.nativeElement ||
      !this.canvas?.nativeElement
    ) {

      this.errorMessage =
        'Please start the camera first.';

      return;
    }

    if (this.loading) {
      return;
    }

    const video = this.video.nativeElement;
    const canvas = this.canvas.nativeElement;

    if (
      !video.videoWidth ||
      !video.videoHeight
    ) {

      this.errorMessage =
        'Camera is not ready. Please wait and try again.';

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

      this.errorMessage =
        'Unable to capture image.';

      return;
    }

    // Capture webcam frame.
    context.drawImage(
      video,
      0,
      0,
      canvas.width,
      canvas.height
    );

    canvas.toBlob(

      blob => {

        if (!blob) {

          this.loading = false;
          this.message = '';

          this.errorMessage =
            'Image capture failed.';

          this.cdr.detectChanges();

          return;
        }

        if (blob.size > 5 * 1024 * 1024) {

          this.loading = false;
          this.message = '';

          this.errorMessage =
            'Image is larger than 5MB.';

          this.cdr.detectChanges();

          return;
        }

        console.log('Sending captured face for recognition...');

        // Existing authentication API.
        this.auth.recognizeStudent(blob).subscribe({

          next: (response: AuthResponse) => {

            this.loading = false;
            this.message = '';

            if (
              !response.success ||
              !response.token ||
              !response.student
            ) {

              this.errorMessage =
                'Student verification failed.';

              this.cdr.detectChanges();

              return;
            }

            console.log('Student face verified successfully.');

            this.stopCamera();

            this.router.navigate([
              '/student/dashboard'
            ]);

          },

          error: (err: any) => {

            console.error(
              'Face recognition failed:',
              err
            );

            this.loading = false;
            this.message = '';

            this.errorMessage =
              err?.error?.message ||
              err?.message ||
              'Face not recognized. Please try again or contact the librarian.';

            this.cdr.detectChanges();
          }

        });

      },

      'image/jpeg',

      0.85

    );
  }

  // ======================================
  // COMPONENT DESTROY
  // ======================================

  ngOnDestroy(): void {

    this.stream?.getTracks().forEach(
      track => track.stop()
    );

    this.stream = undefined;
  }

}
